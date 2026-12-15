import test from "node:test";
import assert from "node:assert/strict";
import { createNeonPersistenceProvider } from "../../../netlify/functions/neon-persistence-provider.mjs";

function cloneState(state) {
  return {
    projects: new Map([...state.projects].map(([key, value]) => [key, structuredClone(value)])),
    files: new Map([...state.files].map(([key, value]) => [key, structuredClone(value)])),
    revisions: new Map([...state.revisions].map(([key, value]) => [key, structuredClone(value)]))
  };
}

function fileKey(projectId, path) { return projectId + ":" + path; }
function revisionKey(projectId, revision) { return projectId + ":" + revision; }

class FakePool {
  constructor() {
    this.state = { projects: new Map(), files: new Map(), revisions: new Map() };
    this.failPath = null;
    this.transactionsStarted = 0;
    this.ownerContextsSet = 0;
  }

  async connect() {
    const pool = this;
    let working = null;
    let ownerContext = null;
    return {
      async query(sql, params = []) {
        const statement = sql.replace(/\s+/g, " ").trim();
        if (statement === "BEGIN") { working = cloneState(pool.state); ownerContext = null; pool.transactionsStarted++; return { rows: [] }; }
        if (statement === "COMMIT") { pool.state = working; working = null; ownerContext = null; return { rows: [] }; }
        if (statement === "ROLLBACK") { working = null; ownerContext = null; return { rows: [] }; }
        if (statement === "SELECT set_config('app.owner_id', $1, true)") {
          if (!working || typeof params[0] !== "string" || !params[0].trim()) throw new Error("invalid owner context");
          ownerContext = params[0];
          pool.ownerContextsSet++;
          return { rows: [{ set_config: ownerContext }] };
        }
        if (!working || !ownerContext) throw new Error("RLS owner context missing");
        return pool.execute(working, statement, params, ownerContext);
      },
      release() {}
    };
  }

  async query() {
    throw new Error("Direct pool.query is forbidden; use an owner-scoped transaction.");
  }

  execute(state, sql, p, ownerContext) {
    if (!ownerContext) throw new Error("RLS owner context missing");
    const ownerParam = sql.startsWith("INSERT INTO qx_projects") ? p[1]
      : sql.startsWith("SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE owner_id") ? p[0]
      : sql.startsWith("SELECT p.id, p.name") ? p[1]
      : (sql.includes("owner_id = $2") || sql.includes("owner_id = $2")) ? p[1]
      : sql.startsWith("INSERT INTO qx_project_revisions") ? p[1]
      : sql.startsWith("INSERT INTO qx_project_files") ? p[1]
      : null;
    if (ownerParam !== null && ownerParam !== ownerContext) throw new Error("RLS owner context mismatch");
    const row = (project) => project ? structuredClone(project) : null;
    if (sql.startsWith("INSERT INTO qx_projects")) {
      const project = {
        id:p[0], owner_id:p[1], name:p[2], description:p[3], language:p[4],
        status:"active", revision:1, created_at:"2026-01-01T00:00:00.000Z",
        updated_at:"2026-01-01T00:00:00.000Z"
      };
      state.projects.set(project.id, project);
      return { rows:[row(project)] };
    }
    if (sql.startsWith("SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE id = $1 AND owner_id = $2 FOR UPDATE")) {
      const project=state.projects.get(p[0]);
      return { rows:project && project.owner_id===p[1] ? [row(project)] : [] };
    }
    if (sql.startsWith("SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE owner_id = $1")) {
      return { rows:[...state.projects.values()].filter(x=>x.owner_id===p[0]).map(row) };
    }
    if (sql.startsWith("SELECT id FROM qx_projects WHERE id = $1 AND owner_id = $2")) {
      const project=state.projects.get(p[0]);
      return { rows:project && project.owner_id===p[1] ? [{id:project.id}] : [] };
    }
    if (sql.startsWith("SELECT id, name, description, language, status, revision, created_at, updated_at FROM qx_projects WHERE id = $1 AND owner_id = $2")) {
      const project=state.projects.get(p[0]);
      return { rows:project && project.owner_id===p[1] ? [row(project)] : [] };
    }
    if (sql.startsWith("SELECT path, content FROM qx_project_files")) {
      return { rows:[...state.files.values()].filter(x=>x.project_id===p[0] && x.owner_id===p[1]).sort((a,b)=>a.path.localeCompare(b.path)).map(x=>({path:x.path,content:x.content})) };
    }
    if (sql.startsWith("SELECT p.id, p.name, p.description, p.language, p.status, p.revision")) {
      const project=state.projects.get(p[0]);
      if(!project || project.owner_id!==p[1]) return {rows:[]};
      const files=[...state.files.values()].filter(x=>x.project_id===p[0] && x.owner_id===p[1]).map(x=>({path:x.path,content:x.content}));
      const revisions=[...state.revisions.values()].filter(x=>x.project_id===p[0] && x.owner_id===p[1]).map(x=>({revision:x.revision,createdAt:x.created_at}));
      return {rows:[{...structuredClone(project),files,revisions}]};
    }
    if (sql.startsWith("SELECT revision, created_at FROM qx_project_revisions")) {
      return { rows:[...state.revisions.values()].filter(x=>x.project_id===p[0] && x.owner_id===p[1]).sort((a,b)=>b.revision-a.revision).map(x=>({revision:x.revision,created_at:x.created_at})) };
    }
    if (sql.startsWith("SELECT snapshot FROM qx_project_revisions")) {
      const rev=state.revisions.get(revisionKey(p[0],p[2]));
      return { rows:rev && rev.owner_id===p[1] ? [{snapshot:rev.snapshot}] : [] };
    }
    if (sql.startsWith("INSERT INTO qx_project_revisions")) {
      const rev={project_id:p[0],owner_id:p[1],revision:p[2],snapshot:JSON.parse(p[3]),created_at:"2026-01-01T00:00:00.000Z"};
      state.revisions.set(revisionKey(p[0],p[2]),rev);
      return { rows:[] };
    }
    if (sql.startsWith("DELETE FROM qx_project_files")) {
      for (const [key,value] of state.files) if(value.project_id===p[0] && value.owner_id===p[1]) state.files.delete(key);
      return { rows:[] };
    }
    if (sql.startsWith("INSERT INTO qx_project_files")) {
      if (p[2] === this.failPath) {
        const error = new Error("simulated database constraint failure");
        error.code = "23514";
        throw error;
      }
      const file={project_id:p[0],owner_id:p[1],path:p[2],content:p[3]};
      state.files.set(fileKey(p[0],p[2]),file);
      return { rows:[] };
    }
    if (sql.startsWith("UPDATE qx_projects SET name = $3, description = $4, language = $5, status = $6")) {
      const project=state.projects.get(p[0]);
      if(!project || project.owner_id!==p[1]) return {rows:[]};
      project.name=p[2];
      project.description=p[3];
      project.language=p[4];
      project.status=p[5];
      project.revision++;
      project.updated_at="2026-01-04T00:00:00.000Z";
      return {rows:[row(project)]};
    }
    if (sql.startsWith("UPDATE qx_projects SET name = COALESCE")) {
      const project=state.projects.get(p[0]);
      if(!project || project.owner_id!==p[1]) return {rows:[]};
      project.name=p[2] ?? project.name;
      project.description=p[3] ?? project.description;
      project.status=p[4] ?? project.status;
      project.revision+=1;
      project.updated_at="2026-01-02T00:00:00.000Z";
      return {rows:[row(project)]};
    }
    if (sql.startsWith("UPDATE qx_projects SET revision = revision + 1")) {
      const project=state.projects.get(p[0]);
      if(!project || project.owner_id!==p[1]) return {rows:[]};
      project.revision+=1;
      project.updated_at="2026-01-03T00:00:00.000Z";
      return {rows:[row(project)]};
    }
    if (sql.startsWith("DELETE FROM qx_projects")) {
      const project=state.projects.get(p[0]);
      if(project && project.owner_id===p[1]) {
        state.projects.delete(p[0]);
        for(const [key,value] of state.files) if(value.project_id===p[0]) state.files.delete(key);
        for(const [key,value] of state.revisions) if(value.project_id===p[0]) state.revisions.delete(key);
      }
      return {rows:[]};
    }
    throw new Error("Unexpected SQL in fake database: " + sql);
  }
}

test("Neon provider creates owner-scoped projects and initial revision snapshots", async () => {
  const pool = new FakePool();
  const provider = createNeonPersistenceProvider({ pool });
  const project = await provider.createProject("owner-a", { name:"Project A", description:"", language:"qx" });
  assert.equal(project.revision, 1);
  assert.equal((await provider.listProjects("owner-a")).length, 1);
  assert.equal((await provider.listProjects("owner-b")).length, 0);
  assert.equal((await provider.getProject("owner-b", project.id)), null);
  assert.deepEqual(await provider.getFiles("owner-a", project.id), []);
  assert.deepEqual(await provider.getRevisions("owner-a", project.id).then(rows=>rows.map(x=>x.revision)), [1]);
});

test("Neon provider atomically replaces file snapshots and enforces optimistic revisions", async () => {
  const pool = new FakePool();
  const provider = createNeonPersistenceProvider({ pool });
  const project = await provider.createProject("owner-a", { name:"Project A", description:"", language:"qx" });
  const renamed = await provider.updateProject("owner-a", project.id, { expectedRevision:1, name:"Renamed" });
  assert.equal(renamed.revision, 2);
  const saved = await provider.saveFiles("owner-a", project.id, {
    expectedRevision:2,
    files:[{path:"src/main.qx",content:"DATA.CREATE(total, 9)"}]
  });
  assert.equal(saved.project.revision, 3);
  assert.deepEqual(await provider.getFiles("owner-a", project.id), [{path:"src/main.qx",content:"DATA.CREATE(total, 9)"}]);
  await assert.rejects(
    provider.saveFiles("owner-a", project.id, {expectedRevision:2,files:[]}),
    (error) => error.code === "REVISION_CONFLICT"
  );
  assert.equal((await provider.getProject("owner-a", project.id)).revision, 3);
  const changed = await provider.updateProject("owner-a", project.id, {expectedRevision:3, name:"Later name"});
  assert.equal(changed.revision, 4);
  const restored = await provider.restoreRevision("owner-a", project.id, {revision:3,expectedRevision:4});
  assert.equal(restored.revision, 5);
  assert.equal(restored.name, "Renamed");
  assert.deepEqual(await provider.getFiles("owner-a", project.id), [{path:"src/main.qx",content:"DATA.CREATE(total, 9)"}]);
  assert.deepEqual((await provider.getRevisions("owner-a", project.id)).map(x=>x.revision), [5,4,3,2,1]);
  const cleared = await provider.saveFiles("owner-a", project.id, {expectedRevision:5,files:[]});
  assert.equal(cleared.project.revision, 6);
  assert.deepEqual(await provider.getFiles("owner-a", project.id), []);
});

test("Neon provider refuses cross-owner deletion and checks revision before delete", async () => {
  const pool = new FakePool();
  const provider = createNeonPersistenceProvider({ pool });
  const project = await provider.createProject("owner-a", { name:"Project A", description:"", language:"qx" });
  assert.equal(await provider.deleteProject("owner-b", project.id, {expectedRevision:1}), false);
  await assert.rejects(
    provider.deleteProject("owner-a", project.id, {expectedRevision:2}),
    (error) => error.code === "REVISION_CONFLICT"
  );
  assert.ok(await provider.getProject("owner-a", project.id));
  assert.equal(await provider.deleteProject("owner-a", project.id, {expectedRevision:1}), true);
  assert.equal(await provider.getProject("owner-a", project.id), null);
});

test("Neon provider exports a portable owner-scoped project snapshot", async () => {
  const provider=createNeonPersistenceProvider({pool:new FakePool()});
  const project=await provider.createProject("owner-a",{name:"Portable",description:"export me",language:"qx"});
  await provider.saveFiles("owner-a",project.id,{expectedRevision:1,files:[{path:"main.qx",content:"DATA.CREATE(x, 1)"}]});
  const exported=await provider.exportProject("owner-a",project.id);
  assert.equal(exported.format,"ALI_QX_PROJECT_EXPORT_V1");
  assert.equal(exported.project.name,"Portable");
  assert.deepEqual(exported.files,[{path:"main.qx",content:"DATA.CREATE(x, 1)"}]);
  assert.equal(exported.revisions.length,2);
  assert.equal(await provider.exportProject("owner-b",project.id),null);
});

test("Neon provider rolls back the entire file snapshot when any insert fails", async () => {
  const pool = new FakePool();
  const provider = createNeonPersistenceProvider({ pool });
  const project = await provider.createProject("owner-a", { name:"Atomic", description:"", language:"qx" });
  pool.failPath = "z-invalid.qx";
  await assert.rejects(
    provider.saveFiles("owner-a", project.id, {
      expectedRevision: 1,
      files: [
        { path:"a.qx", content:"first" },
        { path:"z-invalid.qx", content:"fails" }
      ]
    }),
    error => error.code === "INVALID_INPUT"
  );
  assert.equal((await provider.getProject("owner-a", project.id)).revision, 1);
  assert.deepEqual(await provider.getFiles("owner-a", project.id), []);
  assert.deepEqual((await provider.getRevisions("owner-a", project.id)).map(x=>x.revision), [1]);
});


test("Neon provider requires a trusted owner context and never uses unscoped pool queries", async () => {
  const pool = new FakePool();
  const provider = createNeonPersistenceProvider({ pool });
  await assert.rejects(
    provider.listProjects(""),
    error => error.code === "OWNER_CONTEXT_REQUIRED"
  );
  assert.equal(pool.transactionsStarted, 0);
  const projects = await provider.listProjects("owner-a");
  assert.deepEqual(projects, []);
  assert.equal(pool.transactionsStarted, 1);
  assert.equal(pool.ownerContextsSet, 1);
});
