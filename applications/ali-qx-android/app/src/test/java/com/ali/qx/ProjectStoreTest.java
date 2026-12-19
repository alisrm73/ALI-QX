package com.ali.qx;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;


import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.nio.file.Files;
import java.util.Comparator;

public final class ProjectStoreTest {
    private File filesDirectory;
    private ProjectStore store;

    @Before
    public void setUp() throws IOException {
        filesDirectory = Files.createTempDirectory("ali-qx-project-store-test").toFile();
        store = new ProjectStore(filesDirectory);
    }

    @After
    public void tearDown() throws IOException {
        if (filesDirectory != null && filesDirectory.exists()) {
            try (java.util.stream.Stream<java.nio.file.Path> paths = Files.walk(filesDirectory.toPath())) {
                paths.sorted(Comparator.reverseOrder()).forEach(path -> {
                    try { Files.deleteIfExists(path); } catch (IOException ignored) { }
                });
            }
        }
    }

    @Test
    public void existingProjectAndMainSourceRemainReadable() {
        LocalProject project = store.createProject("legacy");
        String original = store.readSource(project.getId());
        ProjectStore reopened = new ProjectStore(filesDirectory);

        assertEquals(original, reopened.readSource(project.getId()));
        assertEquals("main.qx", reopened.listProjectFiles(project.getId()).get(0).getName());
    }

    @Test
    public void legacyManifestWithEscapedTextAndNestedMetadataRemainsReadable() throws IOException {
        String id = "123e4567-e89b-12d3-a456-426614174000";
        File directory = new File(new File(filesDirectory, "projects"), id);
        assertTrue(directory.mkdirs());
        Files.writeString(new File(directory, "main.qx").toPath(), "legacy source");
        File legacyRevisions = new File(directory, "revisions");
        assertTrue(legacyRevisions.mkdir());
        String legacyRevisionName = "1700000000000-123e4567-e89b-12d3-a456-426614174000.qx";
        Files.writeString(new File(legacyRevisions, legacyRevisionName).toPath(), "legacy revision");
        String legacyJson = "{\"schemaVersion\":1,\"metadata\":{\"id\":\"nested-decoy\"}," +
                "\"title\":\"Legacy \\\"quoted\\\" المشروع\"," +
                "\"id\":\"" + id + "\",\"createdAt\":1700000000000,\"updatedAt\":1700000000001}";
        Files.writeString(new File(directory, "project.json").toPath(), legacyJson);

        LocalProject loaded = store.listProjects().stream()
                .filter(project -> project.getId().equals(id)).findFirst().orElseThrow();
        assertEquals("Legacy \"quoted\" المشروع", loaded.getTitle());
        assertEquals("legacy source", store.readSource(id));
        assertEquals(1, store.listRevisions(id).size());
        assertEquals("legacy revision", store.readRevision(id, legacyRevisionName));
        store.renameProject(id, "renamed");
        assertTrue(Files.readString(new File(directory, "project.json").toPath()).contains("\"schemaVersion\":1"));
    }

    @Test
    public void malformedManifestFailsClosedWithoutOverwritingIt() throws IOException {
        LocalProject project = store.createProject("valid");
        File manifest = new File(new File(new File(filesDirectory, "projects"), project.getId()), "project.json");
        String malformed = "{\"id\":\"broken\",";
        Files.writeString(manifest.toPath(), malformed);
        assertTrue(store.listProjects().stream().noneMatch(item -> item.getId().equals(project.getId())));
        assertEquals(malformed, Files.readString(manifest.toPath()));
    }

    @Test
    public void filePathDepthIsLimitedForEveryFileOperation() {
        LocalProject project = store.createProject("depth");
        String deep = String.join("/", java.util.Collections.nCopies(17, "d")) + "/file.qx";
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(project.getId(), deep));
        assertThrows(IllegalArgumentException.class,
                () -> store.readProjectFile(project.getId(), deep));
        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectFile(project.getId(), deep, "blocked"));
    }

    @Test
    public void restoringNestedRevisionPreservesCurrentContentAsAnotherRevision() {
        LocalProject project = store.createProject("restore");
        store.createProjectDirectory(project.getId(), "src");
        store.createProjectFile(project.getId(), "src/app.qx");
        store.saveProjectFile(project.getId(), "src/app.qx", "version one");
        store.saveProjectFile(project.getId(), "src/app.qx", "version two");
        LocalRevision first = store.listRevisions(project.getId(), "src/app.qx").stream()
                .filter(revision -> "version one".equals(
                        store.readRevision(project.getId(), "src/app.qx", revision.getFileName())))
                .findFirst()
                .orElseThrow(() -> new AssertionError("version one snapshot is missing"));

        store.restoreProjectFile(project.getId(), "src/app.qx", first.getFileName());

        assertEquals("version one", store.readProjectFile(project.getId(), "src/app.qx"));
        assertEquals(3, store.listRevisions(project.getId(), "src/app.qx").size());
        assertTrue(store.listRevisions(project.getId(), "src/app.qx").stream()
                .anyMatch(revision -> {
                    try { return "version two".equals(store.readRevision(project.getId(), "src/app.qx", revision.getFileName())); }
                    catch (RuntimeException error) { return false; }
                }));
    }

    @Test
    public void nestedFilesCanBeCreatedReadSavedAndListed() {
        LocalProject project = store.createProject("nested");
        store.createProjectDirectory(project.getId(), "src/modules");
        store.createProjectFile(project.getId(), "src/modules/app.qx");

        assertEquals("", store.readProjectFile(project.getId(), "src/modules/app.qx"));
        store.saveProjectFile(project.getId(), "src/modules/app.qx", "module app");
        assertEquals("module app", store.readProjectFile(project.getId(), "src/modules/app.qx"));
        assertTrue(store.listProjectFiles(project.getId()).stream()
                .anyMatch(file -> file.getName().equals("src/modules/app.qx")));
    }

    @Test
    public void sameNamedFilesKeepTheirRevisionHistoriesSeparate() {
        LocalProject project = store.createProject("separate revisions");
        store.createProjectDirectory(project.getId(), "left");
        store.createProjectDirectory(project.getId(), "right");
        store.createProjectFile(project.getId(), "left/shared.qx");
        store.createProjectFile(project.getId(), "right/shared.qx");

        store.saveProjectFile(project.getId(), "left/shared.qx", "left current");
        store.saveProjectFile(project.getId(), "right/shared.qx", "right current");

        LocalRevision left = store.listRevisions(project.getId(), "left/shared.qx").get(0);
        LocalRevision right = store.listRevisions(project.getId(), "right/shared.qx").get(0);
        assertEquals("", store.readRevision(project.getId(), "left/shared.qx", left.getFileName()));
        assertEquals("", store.readRevision(project.getId(), "right/shared.qx", right.getFileName()));
        assertEquals(1, store.listRevisions(project.getId(), "left/shared.qx").size());
        assertEquals(1, store.listRevisions(project.getId(), "right/shared.qx").size());
    }

    @Test
    public void traversalAbsoluteAndBackslashPathsAreRejected() {
        LocalProject project = store.createProject("path validation");
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(project.getId(), "../outside.qx"));
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(project.getId(), "/outside.qx"));
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(project.getId(), "src/../../outside.qx"));
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(project.getId(), "src\\\\outside.qx"));
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectDirectory(project.getId(), "safe/../escape"));
        assertFalse(new File(filesDirectory, "outside.qx").exists());
    }

    @Test
    public void fileCreationNeverOverwritesAnExistingFile() {
        LocalProject project = store.createProject("no overwrite");
        store.createProjectFile(project.getId(), "same.qx");
        store.saveProjectFile(project.getId(), "same.qx", "keep me");

        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(project.getId(), "same.qx"));
        assertEquals("keep me", store.readProjectFile(project.getId(), "same.qx"));
    }

    @Test
    public void projectDirectorySymlinksAreRejectedBeforeCanonicalization() throws IOException {
        LocalProject project = store.createProject("real project");
        File projectsRoot = new File(filesDirectory, "projects");
        File realDirectory = new File(projectsRoot, project.getId());
        String aliasId = "123e4567-e89b-12d3-a456-426614174099";
        File aliasDirectory = new File(projectsRoot, aliasId);
        Files.createSymbolicLink(aliasDirectory.toPath(), realDirectory.toPath());

        assertThrows(IllegalArgumentException.class, () -> store.readSource(aliasId));
        assertThrows(IllegalArgumentException.class, () -> store.renameProject(aliasId, "must not rename"));
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectDirectory(aliasId, "injected"));
        assertEquals(1, store.listProjects().size());
        assertEquals("# مشروع ALI-QX جديد\n# اكتب مواصفاتك أو شيفرة QX هنا.\n",
                store.readSource(project.getId()));
        assertFalse(new File(realDirectory, "injected").exists());
    }

    @Test
    public void symbolicLinksAreRejectedForFilesAndDirectories() throws IOException {
        LocalProject project = store.createProject("symlinks");
        store.createProjectDirectory(project.getId(), "safe");
        File projectDirectory = new File(new File(filesDirectory, "projects"), project.getId());
        File externalDirectory = Files.createTempDirectory(filesDirectory.toPath(), "external").toFile();
        File externalFile = new File(externalDirectory, "secret.qx");
        Files.writeString(externalFile.toPath(), "external data");

        Files.createSymbolicLink(new File(projectDirectory, "safe/link.qx").toPath(), externalFile.toPath());
        Files.createSymbolicLink(new File(projectDirectory, "safe/alias").toPath(), externalDirectory.toPath());

        assertThrows(IllegalArgumentException.class,
                () -> store.readProjectFile(project.getId(), "safe/link.qx"));
        assertThrows(IllegalArgumentException.class,
                () -> store.readProjectFile(project.getId(), "safe/alias/secret.qx"));
        assertEquals("external data", Files.readString(externalFile.toPath()));
    }

    @Test
    public void fileCountAndUtf8ByteLimitsAreEnforced() {
        LocalProject countProject = store.createProject("count limit");
        for (int index = 0; index < 99; index++) {
            store.createProjectFile(countProject.getId(), "file" + index + ".qx");
        }
        assertEquals(100, store.listProjectFiles(countProject.getId()).size());
        assertThrows(IllegalArgumentException.class,
                () -> store.createProjectFile(countProject.getId(), "overflow.qx"));

        LocalProject sizeProject = store.createProject("size limit");
        store.createProjectFile(sizeProject.getId(), "large.qx");
        String tooLarge = "ع".repeat(1_000_001);
        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectFile(sizeProject.getId(), "large.qx", tooLarge));
    }

    @Test
    public void oversizedExistingFileIsNotArchivedOrOverwritten() throws IOException {
        LocalProject project = store.createProject("oversized existing");
        store.createProjectFile(project.getId(), "large.qx");
        File file = new File(new File(new File(filesDirectory, "projects"), project.getId()), "large.qx");
        byte[] original = new byte[2_000_001];
        java.util.Arrays.fill(original, (byte) 'x');
        Files.write(file.toPath(), original);

        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectFile(project.getId(), "large.qx", "replacement"));
        assertEquals(original.length, Files.size(file.toPath()));
        assertEquals(0, store.listRevisions(project.getId(), "large.qx").size());
    }

    @Test
    public void mainSourceRevisionHistoryRemainsCompatible() {
        LocalProject project = store.createProject("main revisions");
        String original = store.readSource(project.getId());
        store.saveSource(project.getId(), "updated main source");

        LocalRevision revision = store.listRevisions(project.getId()).get(0);
        assertEquals(original, store.readRevision(project.getId(), revision.getFileName()));
        assertEquals("updated main source", store.readSource(project.getId()));
    }

    @Test
    public void projectEntriesAndTreePreserveNestedAndEmptyDirectories() {
        LocalProject project = store.createProject("tree");
        store.createProjectDirectory(project.getId(), "src/empty");
        store.createProjectDirectory(project.getId(), "src/modules");
        store.createProjectFile(project.getId(), "src/modules/app.qx");

        java.util.List<LocalProjectEntry> entries = store.listProjectEntries(project.getId());
        assertTrue(entries.stream().anyMatch(entry -> entry.getName().equals("src") && entry.isDirectory()));
        assertTrue(entries.stream().anyMatch(entry -> entry.getName().equals("src/empty") && entry.isDirectory()));
        assertTrue(entries.stream().anyMatch(entry -> entry.getName().equals("src/modules/app.qx") && !entry.isDirectory()));

        java.util.List<ProjectTreeNode> tree = ProjectTreeBuilder.build(entries);
        assertTrue(tree.stream().anyMatch(node -> node.getName().equals("main.qx") && !node.isDirectory()));
        ProjectTreeNode src = tree.stream().filter(node -> node.getName().equals("src")).findFirst().orElseThrow();
        assertTrue(src.isDirectory());
        assertTrue(src.getChildren().stream().anyMatch(node -> node.getName().equals("empty") && node.isDirectory()));
        ProjectTreeNode modules = src.getChildren().stream()
                .filter(node -> node.getName().equals("modules")).findFirst().orElseThrow();
        assertEquals("src/modules/app.qx", modules.getChildren().get(0).getPath());
        assertFalse(modules.getChildren().get(0).isDirectory());
    }

    @Test
    public void movingFilePreservesItsRevisionHistoryAndRejectsOverwrite() {
        LocalProject project = store.createProject("move file");
        store.createProjectDirectory(project.getId(), "src");
        store.createProjectDirectory(project.getId(), "dest");
        store.createProjectFile(project.getId(), "src/app.qx");
        store.saveProjectFile(project.getId(), "src/app.qx", "current app");
        LocalRevision revision = store.listRevisions(project.getId(), "src/app.qx").get(0);

        store.moveProjectEntry(project.getId(), "src/app.qx", "dest/renamed.qx", false);

        assertEquals("current app", store.readProjectFile(project.getId(), "dest/renamed.qx"));
        assertEquals("", store.readRevision(project.getId(), "dest/renamed.qx", revision.getFileName()));
        assertEquals(0, store.listRevisions(project.getId(), "src/app.qx").size());
        store.createProjectFile(project.getId(), "src/app.qx");
        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntry(project.getId(), "dest/renamed.qx", "src/app.qx", false));
        assertEquals("current app", store.readProjectFile(project.getId(), "dest/renamed.qx"));
    }

    @Test
    public void movingDirectoryPreservesNestedFilesAndRevisionTrees() {
        LocalProject project = store.createProject("move directory");
        store.createProjectDirectory(project.getId(), "src/modules");
        store.createProjectDirectory(project.getId(), "archive");
        store.createProjectFile(project.getId(), "src/modules/app.qx");
        store.saveProjectFile(project.getId(), "src/modules/app.qx", "module current");
        LocalRevision revision = store.listRevisions(project.getId(), "src/modules/app.qx").get(0);

        store.moveProjectEntry(project.getId(), "src", "archive/source", true);

        assertEquals("module current", store.readProjectFile(project.getId(), "archive/source/modules/app.qx"));
        assertEquals("", store.readRevision(project.getId(), "archive/source/modules/app.qx", revision.getFileName()));
        assertTrue(store.listProjectEntries(project.getId()).stream()
                .anyMatch(entry -> entry.isDirectory() && entry.getName().equals("archive/source")));
    }

    @Test
    public void trashAndRestorePreserveFileContentAndRevisionHistory() {
        LocalProject project = store.createProject("recoverable trash");
        store.createProjectDirectory(project.getId(), "src");
        store.createProjectFile(project.getId(), "src/app.qx");
        store.saveProjectFile(project.getId(), "src/app.qx", "keep current");
        LocalRevision revision = store.listRevisions(project.getId(), "src/app.qx").get(0);

        LocalTrashEntry trashed = store.moveProjectEntryToTrash(project.getId(), "src/app.qx", false);
        assertTrue(store.listProjectFiles(project.getId()).stream()
                .noneMatch(file -> file.getName().equals("src/app.qx")));
        assertEquals(1, store.listProjectTrash(project.getId()).size());

        store.restoreProjectTrash(project.getId(), trashed.getId());

        assertEquals("keep current", store.readProjectFile(project.getId(), "src/app.qx"));
        assertEquals("", store.readRevision(project.getId(), "src/app.qx", revision.getFileName()));
        assertTrue(store.listProjectTrash(project.getId()).isEmpty());
    }

    @Test
    public void trashRestoreRejectsOccupiedPathsAndMainFileDeletion() {
        LocalProject project = store.createProject("trash collision");
        store.createProjectFile(project.getId(), "draft.qx");
        LocalTrashEntry trashed = store.moveProjectEntryToTrash(project.getId(), "draft.qx", false);
        store.createProjectFile(project.getId(), "draft.qx");

        assertThrows(IllegalArgumentException.class,
                () -> store.restoreProjectTrash(project.getId(), trashed.getId()));
        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntryToTrash(project.getId(), "main.qx", false));
        assertEquals("", store.readProjectFile(project.getId(), "draft.qx"));
        assertEquals(1, store.listProjectTrash(project.getId()).size());
    }

    @Test
    public void fileOperationsRejectTraversalAndProtectedEntrypoint() {
        LocalProject project = store.createProject("operation guards");
        store.createProjectDirectory(project.getId(), "safe");
        store.createProjectFile(project.getId(), "safe/app.qx");

        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntry(project.getId(), "safe/app.qx", "../escape.qx", false));
        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntry(project.getId(), "main.qx", "safe/main.qx", false));
        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntry(project.getId(), "safe", "safe/child", true));
        assertEquals("# مشروع ALI-QX جديد\n# اكتب مواصفاتك أو شيفرة QX هنا.\n",
                store.readSource(project.getId()));
    }


    @Test
    public void trashAndRestoreDirectoryPreservesNestedRevisionTrees() {
        LocalProject project = store.createProject("trash directory");
        store.createProjectDirectory(project.getId(), "src/modules");
        store.createProjectFile(project.getId(), "src/modules/app.qx");
        store.saveProjectFile(project.getId(), "src/modules/app.qx", "module saved");
        LocalRevision revision = store.listRevisions(project.getId(), "src/modules/app.qx").get(0);

        LocalTrashEntry trashed = store.moveProjectEntryToTrash(project.getId(), "src", true);
        assertTrue(store.listProjectFiles(project.getId()).stream()
                .noneMatch(file -> file.getName().startsWith("src/")));
        store.restoreProjectTrash(project.getId(), trashed.getId());

        assertEquals("module saved", store.readProjectFile(project.getId(), "src/modules/app.qx"));
        assertEquals("", store.readRevision(project.getId(), "src/modules/app.qx", revision.getFileName()));
    }

    @Test
    public void directoryOperationsRejectSymbolicLinkDescendants() throws IOException {
        LocalProject project = store.createProject("linked descendant");
        store.createProjectDirectory(project.getId(), "src");
        File projectDirectory = new File(new File(filesDirectory, "projects"), project.getId());
        File outside = Files.createTempDirectory(filesDirectory.toPath(), "outside-tree").toFile();
        File secret = new File(outside, "secret.qx");
        Files.writeString(secret.toPath(), "external secret");
        Files.createSymbolicLink(new File(projectDirectory, "src/linked.qx").toPath(), secret.toPath());

        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntry(project.getId(), "src", "renamed", true));
        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntryToTrash(project.getId(), "src", true));
        assertEquals("external secret", Files.readString(secret.toPath()));
        assertTrue(new File(projectDirectory, "src").isDirectory());
    }

    @Test
    public void revisionStorageSymlinkCannotRedirectMoveOutsideProject() throws IOException {
        LocalProject project = store.createProject("revision symlink");
        store.createProjectDirectory(project.getId(), "src");
        store.createProjectDirectory(project.getId(), "dest");
        store.createProjectFile(project.getId(), "src/app.qx");
        File projectDirectory = new File(new File(filesDirectory, "projects"), project.getId());
        File revisions = new File(projectDirectory, "revisions");
        assertTrue(revisions.mkdir());
        File outside = Files.createTempDirectory(filesDirectory.toPath(), "outside-revisions").toFile();
        Files.createSymbolicLink(new File(revisions, "paths").toPath(), outside.toPath());

        assertThrows(IllegalArgumentException.class,
                () -> store.moveProjectEntry(project.getId(), "src/app.qx", "dest/app.qx", false));
        assertTrue(new File(projectDirectory, "src/app.qx").isFile());
        assertFalse(new File(projectDirectory, "dest/app.qx").exists());
        assertEquals(0, outside.listFiles().length);
    }


    @Test
    public void trashRootSymlinkCannotExposeOrRestoreExternalContent() throws IOException {
        LocalProject project = store.createProject("trash root symlink");
        File projectDirectory = new File(new File(filesDirectory, "projects"), project.getId());
        File outside = Files.createTempDirectory(filesDirectory.toPath(), "outside-trash").toFile();
        String id = "123e4567-e89b-12d3-a456-426614174088";
        File fakeEntry = new File(outside, id);
        assertTrue(fakeEntry.mkdir());
        Files.writeString(new File(fakeEntry, "metadata").toPath(), "draft.qx\nfalse\n1700000000000");
        Files.writeString(new File(fakeEntry, "payload").toPath(), "external payload");
        Files.createSymbolicLink(new File(projectDirectory, ".trash").toPath(), outside.toPath());

        assertThrows(IllegalArgumentException.class, () -> store.listProjectTrash(project.getId()));
        assertThrows(IllegalArgumentException.class, () -> store.restoreProjectTrash(project.getId(), id));
        assertEquals("external payload", Files.readString(new File(fakeEntry, "payload").toPath()));
    }

    @Test
    public void compareRevisionsReturnsOnlyTheSelectedFilesSnapshots() {
        LocalProject project = store.createProject("revision comparison");
        store.createProjectFile(project.getId(), "src.qx");
        store.saveProjectFile(project.getId(), "src.qx", "first version");
        LocalRevision first = store.listRevisions(project.getId(), "src.qx").get(0);
        store.saveProjectFile(project.getId(), "src.qx", "second version");
        LocalRevision second = store.listRevisions(project.getId(), "src.qx").stream()
                .filter(revision -> !revision.getFileName().equals(first.getFileName()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("expected a second distinct snapshot"));

        LocalRevisionComparison comparison = store.compareRevisions(
                project.getId(), "src.qx", first.getFileName(), second.getFileName());

        assertEquals(first.getFileName(), comparison.getFirstRevision().getFileName());
        assertEquals(second.getFileName(), comparison.getSecondRevision().getFileName());
        assertEquals("", comparison.getFirstContent());
        assertEquals("first version", comparison.getSecondContent());
    }

    @Test
    public void compareRevisionsRejectsSameOrForeignSnapshots() {
        LocalProject project = store.createProject("revision comparison isolation");
        store.createProjectFile(project.getId(), "left.qx");
        store.createProjectFile(project.getId(), "right.qx");
        store.saveProjectFile(project.getId(), "left.qx", "left revision");
        store.saveProjectFile(project.getId(), "right.qx", "right revision");
        String leftRevision = store.listRevisions(project.getId(), "left.qx").get(0).getFileName();
        String rightRevision = store.listRevisions(project.getId(), "right.qx").get(0).getFileName();

        assertThrows(IllegalArgumentException.class, () ->
                store.compareRevisions(project.getId(), "left.qx", leftRevision, leftRevision));
        assertThrows(IllegalArgumentException.class, () ->
                store.compareRevisions(project.getId(), "left.qx", leftRevision, rightRevision));
        assertThrows(IllegalArgumentException.class, () ->
                store.compareRevisions(project.getId(), "../outside.qx", leftRevision, rightRevision));
    }

    @Test
    public void revisionDiffReportsAddedAndRemovedLines() {
        RevisionDiff.Result result = RevisionDiff.compare(
                "alpha\nold\nomega\n",
                "alpha\nnew\nextra\nomega\n");

        assertEquals(2, result.getAddedLines());
        assertEquals(1, result.getRemovedLines());
        assertTrue(result.getDiffText().contains("- L2: old"));
        assertTrue(result.getDiffText().contains("+ L2: new"));
        assertTrue(result.getDiffText().contains("+ L3: extra"));
        assertFalse(result.getTruncated());
    }

    @Test
    public void revisionDiffTreatsCrLfAndLfAsEquivalent() {
        RevisionDiff.Result result = RevisionDiff.compare("one\r\ntwo\r\n", "one\ntwo\n");
        assertEquals(0, result.getAddedLines());
        assertEquals(0, result.getRemovedLines());
        assertEquals("", result.getDiffText());
    }

    @Test
    public void revisionDiffRejectsInputsBeyondSafeBounds() {
        String tooManyLines = String.join("\n", java.util.Collections.nCopies(602, "line"));
        assertThrows(IllegalArgumentException.class, () -> RevisionDiff.compare(tooManyLines, "line"));
        assertThrows(IllegalArgumentException.class,
                () -> RevisionDiff.compare("x".repeat(200_001), "small"));
    }

    @Test
    public void revisionDiffMarksOutputTruncationWithoutLosingCounts() {
        RevisionDiff.Result result = RevisionDiff.compare("old", "x".repeat(25_001));
        assertEquals(1, result.getAddedLines());
        assertEquals(1, result.getRemovedLines());
        assertTrue(result.getTruncated());
    }

    @Test
    public void revisionDiffTreatsEmptyAndNewlineTerminatedFilesAsExpected() {
        RevisionDiff.Result result = RevisionDiff.compare("", "new line\n");
        assertEquals(1, result.getAddedLines());
        assertEquals(0, result.getRemovedLines());
        assertEquals("+ L1: new line\n", result.getDiffText());
    }

    @Test
    public void revisionDiffPreservesArabicUnicodeAndInteriorBlankLines() {
        RevisionDiff.Result result = RevisionDiff.compare(
                "عنوان\n\nمرحبا 🌍\nالنهاية\n",
                "عنوان\n\nأهلاً بالعالم 🌍\nالنهاية\n");

        assertEquals(1, result.getAddedLines());
        assertEquals(1, result.getRemovedLines());
        assertTrue(result.getDiffText().contains("- L3: مرحبا 🌍"));
        assertTrue(result.getDiffText().contains("+ L3: أهلاً بالعالم 🌍"));
        assertFalse(result.getDiffText().contains("L2:"));
    }

    @Test
    public void compareRevisionsIsReadOnlyAndKeepsSameNamedNestedHistoriesSeparate() {
        LocalProject project = store.createProject("read only nested comparison");
        store.createProjectDirectory(project.getId(), "left");
        store.createProjectDirectory(project.getId(), "right");
        store.createProjectFile(project.getId(), "left/app.qx");
        store.createProjectFile(project.getId(), "right/app.qx");
        store.saveProjectFile(project.getId(), "left/app.qx", "left version one");
        String leftFirst = store.listRevisions(project.getId(), "left/app.qx").get(0).getFileName();
        store.saveProjectFile(project.getId(), "left/app.qx", "left version two");
        String leftSecond = store.listRevisions(project.getId(), "left/app.qx").get(0).getFileName();
        store.saveProjectFile(project.getId(), "right/app.qx", "right version one");
        String rightRevision = store.listRevisions(project.getId(), "right/app.qx").get(0).getFileName();

        java.util.List<String> before = store.listRevisions(project.getId(), "left/app.qx").stream()
                .map(LocalRevision::getFileName).collect(java.util.stream.Collectors.toList());
        String currentBefore = store.readProjectFile(project.getId(), "left/app.qx");

        LocalRevisionComparison comparison = store.compareRevisions(
                project.getId(), "left/app.qx", leftFirst, leftSecond);

        assertEquals("left version one", comparison.getSecondContent());
        assertEquals(before, store.listRevisions(project.getId(), "left/app.qx").stream()
                .map(LocalRevision::getFileName).collect(java.util.stream.Collectors.toList()));
        assertEquals(currentBefore, store.readProjectFile(project.getId(), "left/app.qx"));
        assertThrows(IllegalArgumentException.class, () ->
                store.compareRevisions(project.getId(), "left/app.qx", leftFirst, rightRevision));
    }


    @Test
    public void projectModelManifestIsStoredPerProjectAndSurvivesReopen() {
        LocalProject project = store.createProject("model persistence");
        String digest = projectModelDigest(project.getId(), 1, "Model test", "android");
        String model = projectModelJson(project.getId(), digest.substring(7), 1, "draft", null);
        assertEquals(digest, store.saveProjectModel(project.getId(), model, null));
        ProjectStore reopened = new ProjectStore(filesDirectory);
        assertEquals(model, reopened.readProjectModel(project.getId()));
    }

    @Test
    public void projectModelUpdatesRequireTheExactPreviouslyReadDigest() {
        LocalProject project = store.createProject("model optimistic lock");
        String firstDigest = projectModelDigest(project.getId(), 1, "Model test", "android");
        String secondDigest = projectModelDigest(project.getId(), 2, "Model test", "android");
        store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), firstDigest.substring(7), 1, "draft", null), null);
        assertThrows(IllegalArgumentException.class, () -> store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), secondDigest.substring(7), 2, "draft", null), null));
        assertThrows(IllegalArgumentException.class, () -> store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), secondDigest.substring(7), 2, "draft", null), secondDigest));
        assertEquals(secondDigest, store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), secondDigest.substring(7), 2, "draft", null), firstDigest));
        assertTrue(store.readProjectModel(project.getId()).contains(secondDigest));
    }

    @Test
    public void projectModelRejectsContentTamperingWithTheOriginalDigestOnSaveAndRead() throws Exception {
        LocalProject project = store.createProject("model digest integrity");
        String digest = projectModelDigest(project.getId(), 1, "Model test", "android");
        String valid = projectModelJson(project.getId(), digest.substring(7), 1, "approved",
                digest.substring(7));
        store.saveProjectModel(project.getId(), valid, null);

        String tampered = valid.replace("\"title\":\"Model test\"", "\"title\":\"Tampered model\"");
        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectModel(project.getId(), tampered, digest));

        java.io.File stored = new java.io.File(
                new java.io.File(new java.io.File(filesDirectory, "projects"), project.getId()),
                "project-model.json");
        java.nio.file.Files.write(stored.toPath(), tampered.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThrows(IllegalArgumentException.class, () -> store.readProjectModel(project.getId()));
        AndroidProjectWorkspaceAdapter adapter = new AndroidProjectWorkspaceAdapter(store);
        assertThrows(IllegalArgumentException.class, () ->
                adapter.readFile(project.getId(), digest, "main.qx"));
    }

    @Test
    public void projectModelCanonicalDigestMatchesNullTargetArabicUnicodeAndRevisionNumber() {
        LocalProject project = store.createProject("model canonical JSON");
        String title = "مواصفات \"QX\"\n🌍";
        String digest = projectModelDigest(project.getId(), 7, title, null);
        String model = projectModelJson(project.getId(), digest.substring(7), 7, "draft", null, title, null);
        assertEquals(digest, store.saveProjectModel(project.getId(), model, null));
        assertEquals(model, store.readProjectModel(project.getId()));
    }

    @Test
    public void projectModelRejectsRevisionOutsideJavaScriptSafeIntegerRange() {
        LocalProject project = store.createProject("unsafe model revision");
        long unsafeRevision = 9_007_199_254_740_992L;
        String digest = projectModelDigest(project.getId(), unsafeRevision, "Model test", "android");
        String model = projectModelJson(project.getId(), digest.substring(7), unsafeRevision, "draft", null);
        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectModel(project.getId(), model, null));
        assertEquals(null, store.readProjectModel(project.getId()));
    }

    @Test
    public void projectModelCannotBeWrittenIntoAnotherProjectOrWithInvalidApproval() {
        LocalProject first = store.createProject("first model");
        LocalProject second = store.createProject("second model");
        String firstDigest = projectModelDigest(first.getId(), 1, "Model test", "android");
        String foreign = projectModelJson(first.getId(), firstDigest.substring(7), 1, "draft", null);
        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectModel(second.getId(), foreign, null));
        String invalidApproval = projectModelJson(first.getId(), firstDigest.substring(7),
                1, "approved", "e".repeat(64));
        assertThrows(IllegalArgumentException.class,
                () -> store.saveProjectModel(first.getId(), invalidApproval, null));
        assertEquals(null, store.readProjectModel(first.getId()));
        assertEquals(null, store.readProjectModel(second.getId()));
    }

    @Test
    public void malformedOrOversizedProjectModelIsRejectedWithoutReplacingStoredValue() {
        LocalProject project = store.createProject("model bounds");
        String digest = projectModelDigest(project.getId(), 1, "Model test", "android");
        String valid = projectModelJson(project.getId(), digest.substring(7), 1, "draft", null);
        store.saveProjectModel(project.getId(), valid, null);
        assertThrows(RuntimeException.class, () -> store.saveProjectModel(project.getId(), "{bad", digest));
        assertThrows(IllegalArgumentException.class, () -> store.saveProjectModel(project.getId(),
                "x".repeat(256_001), digest));
        assertEquals(valid, store.readProjectModel(project.getId()));
    }

    @Test
    public void approvedWorkspaceRequiresOwnerConfirmationAndPreservesBackup() {
        LocalProject project = store.createProject("approved workspace");
        store.createProjectFile(project.getId(), "src.qx");
        store.saveProjectFile(project.getId(), "src.qx", "original");
        String projectDigest = projectModelDigest(project.getId(), 1, "Model test", "android");
        store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), projectDigest.substring(7), 1, "approved",
                        projectDigest.substring(7)), null);
        ApprovedProjectModel approvedModel = store.readApprovedProjectModel(project.getId());
        assertEquals(project.getId(), approvedModel.getProjectId());
        assertEquals("Model test", approvedModel.getTitle());
        assertEquals(projectDigest, approvedModel.getDigest());
        AndroidProjectWorkspaceAdapter adapter = new AndroidProjectWorkspaceAdapter(store);

        AndroidWorkspaceFile read = adapter.readFile(project.getId(), projectDigest, "src.qx");
        assertEquals("original", read.getContent());
        assertEquals(sha256("original"), read.getContentDigest());
        assertThrows(IllegalArgumentException.class, () -> adapter.writeFile(
                project.getId(), projectDigest, "src.qx", "blocked", sha256("original"), false));

        AndroidWorkspaceWriteReceipt receipt = adapter.writeFile(
                project.getId(), projectDigest, "src.qx", "updated", sha256("original"), true);
        assertEquals(sha256("updated"), receipt.getContentDigest());
        assertTrue(receipt.getBackupPreserved());
        assertEquals("updated", store.readProjectFile(project.getId(), "src.qx"));
        assertEquals(2, store.listRevisions(project.getId(), "src.qx").size());
    }

    @Test
    public void approvedWorkspaceRejectsDraftStaleContentAndForeignProject() {
        LocalProject project = store.createProject("workspace guards");
        LocalProject other = store.createProject("foreign workspace");
        store.createProjectFile(project.getId(), "source.qx");
        store.saveProjectFile(project.getId(), "source.qx", "current");
        String projectDigest = projectModelDigest(project.getId(), 1, "Model test", "android");
        store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), projectDigest.substring(7), 1, "draft", null), null);
        AndroidProjectWorkspaceAdapter adapter = new AndroidProjectWorkspaceAdapter(store);

        assertEquals(null, store.readApprovedProjectModel(project.getId()));
        assertThrows(IllegalArgumentException.class, () ->
                adapter.readFile(project.getId(), projectDigest, "source.qx"));
        store.saveProjectModel(project.getId(),
                projectModelJson(project.getId(), projectDigest.substring(7), 1, "approved",
                        projectDigest.substring(7)), projectDigest);
        assertThrows(IllegalArgumentException.class, () -> adapter.writeFile(
                project.getId(), projectDigest, "source.qx", "stale", sha256("not-current"), true));
        assertThrows(IllegalStateException.class, () ->
                adapter.readFile(other.getId(), projectDigest, "source.qx"));
        assertThrows(IllegalArgumentException.class, () ->
                adapter.readFile(project.getId(), projectDigest, "../escape.qx"));
        assertEquals("current", store.readProjectFile(project.getId(), "source.qx"));
    }

    private static String sha256(String value) {
        try {
            byte[] bytes = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder result = new StringBuilder("sha256:");
            for (byte item : bytes) result.append(String.format("%02x", item & 0xff));
            return result.toString();
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new AssertionError(error);
        }
    }

    static String projectModelDigest(String projectId, long revision, String title, String target) {
        String targetJson = target == null ? "null" : "\"" + target + "\"";
        String canonical = "{\"dataRequirements\":[],\"description\":\"Stored project model\"," +
                "\"integrationRequirements\":[],\"openQuestions\":[],\"pages\":[],\"projectId\":\"" +
                projectId + "\",\"requirements\":[],\"revision\":" + revision +
                ",\"schemaVersion\":\"1.0.0\",\"target\":" + targetJson +
                ",\"title\":" + jsonString(title) + "}";
        return sha256(canonical);
    }

    private static String jsonString(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("\b", "\\b").replace("\f", "\\f").replace("\n", "\\n")
                .replace("\r", "\\r").replace("\t", "\\t") + "\"";
    }

    @Test
    public void projectPackageRejectsTraversalPathBeforeCreatingProject() throws Exception {
        LocalProject original = store.createProject("path traversal");
        byte[] archive = exportPackage(original.getId());
        Map<String, byte[]> entries = readZipEntries(archive);
        String manifest = new String(entries.get("qx-package/manifest.tsv"), StandardCharsets.UTF_8);
        String safePath = base64Url("main.qx");
        String traversalPath = base64Url("../escape.qx");
        manifest = manifest.replace(safePath, traversalPath);
        entries.remove("files/main.qx");
        entries.put("files/../escape.qx", store.readSource(original.getId())
                .getBytes(StandardCharsets.UTF_8));
        entries.put("qx-package/manifest.tsv", manifest.getBytes(StandardCharsets.UTF_8));
        int before = store.listProjects().size();

        assertThrows(IllegalArgumentException.class, () -> new ProjectPackageTransfer(store)
                .importProject(new ByteArrayInputStream(writeZipEntries(entries))));
        assertEquals(before, store.listProjects().size());
        assertFalse(new File(filesDirectory, "escape.qx").exists());
    }

    @Test
    public void projectPackageRejectsDuplicateManifestRecordsBeforeCreatingProject() throws Exception {
        LocalProject original = store.createProject("duplicate manifest record");
        Map<String, byte[]> entries = readZipEntries(exportPackage(original.getId()));
        String manifest = new String(entries.get("qx-package/manifest.tsv"), StandardCharsets.UTF_8);
        String[] lines = manifest.split("\\n");
        String duplicate = null;
        for (String line : lines) if (line.startsWith("ENTRY\t")) { duplicate = line; break; }
        assertTrue(duplicate != null);
        entries.put("qx-package/manifest.tsv",
                (manifest + duplicate + "\n").getBytes(StandardCharsets.UTF_8));
        int before = store.listProjects().size();

        assertThrows(IllegalArgumentException.class, () -> new ProjectPackageTransfer(store)
                .importProject(new ByteArrayInputStream(writeZipEntries(entries))));
        assertEquals(before, store.listProjects().size());
    }

    @Test
    public void projectPackageRejectsMissingDeclaredPayloadBeforeCreatingProject() throws Exception {
        LocalProject original = store.createProject("missing payload");
        Map<String, byte[]> entries = readZipEntries(exportPackage(original.getId()));
        entries.remove("files/main.qx");
        int before = store.listProjects().size();

        assertThrows(IllegalArgumentException.class, () -> new ProjectPackageTransfer(store)
                .importProject(new ByteArrayInputStream(writeZipEntries(entries))));
        assertEquals(before, store.listProjects().size());
    }

    @Test
    public void projectPackageRejectsDeclaredOversizedFileBeforeCreatingProject() throws Exception {
        LocalProject original = store.createProject("oversized declared file");
        Map<String, byte[]> entries = readZipEntries(exportPackage(original.getId()));
        String manifest = new String(entries.get("qx-package/manifest.tsv"), StandardCharsets.UTF_8);
        String[] lines = manifest.split("\\n");
        StringBuilder changed = new StringBuilder();
        for (String line : lines) {
            if (line.startsWith("ENTRY\tF\t")) {
                String[] fields = line.split("\t");
                line = "ENTRY\tF\t" + fields[2] + "\t" + fields[3] +
                        "\t2000001\t" + fields[5];
            }
            if (!line.isEmpty()) changed.append(line).append('\n');
        }
        entries.put("qx-package/manifest.tsv", changed.toString().getBytes(StandardCharsets.UTF_8));
        int before = store.listProjects().size();

        assertThrows(IllegalArgumentException.class, () -> new ProjectPackageTransfer(store)
                .importProject(new ByteArrayInputStream(writeZipEntries(entries))));
        assertEquals(before, store.listProjects().size());
    }

    @Test
    public void projectPackageRejectsOversizedRawArchiveIncludingTrailingBytes() throws Exception {
        LocalProject original = store.createProject("oversized raw archive");
        byte[] archive = exportPackage(original.getId());
        int before = store.listProjects().size();
        InputStream oversized = new TrailingBytesInputStream(archive, 52L * 1024L * 1024L + 1L);

        assertThrows(IllegalArgumentException.class,
                () -> new ProjectPackageTransfer(store).importProject(oversized));
        assertEquals(before, store.listProjects().size());
    }

    private static final class TrailingBytesInputStream extends InputStream {
        private final ByteArrayInputStream prefix;
        private long remaining;

        private TrailingBytesInputStream(byte[] prefix, long trailingBytes) {
            this.prefix = new ByteArrayInputStream(prefix);
            this.remaining = trailingBytes;
        }

        @Override
        public int read() {
            int value = prefix.read();
            if (value >= 0) return value;
            if (remaining <= 0) return -1;
            remaining--;
            return 0;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
            int count = prefix.read(buffer, offset, length);
            if (count > 0) return count;
            if (remaining <= 0) return -1;
            int fill = (int) Math.min((long) length, remaining);
            Arrays.fill(buffer, offset, offset + fill, (byte) 0);
            remaining -= fill;
            return fill;
        }
    }

    @Test
    public void projectPackageRollsBackNewProjectWhenModelValidationFailsAfterFileWrites() throws Exception {
        LocalProject original = store.createProject("rollback import");
        String digest = projectModelDigest(original.getId(), 1, "Rollback model", "android");
        store.saveProjectModel(original.getId(),
                projectModelJson(original.getId(), digest.substring(7), 1, "draft", null,
                        "Rollback model", "android"), null);
        Map<String, byte[]> entries = readZipEntries(exportPackage(original.getId()));
        byte[] invalidModel = "{".getBytes(StandardCharsets.UTF_8);
        String manifest = new String(entries.get("qx-package/manifest.tsv"), StandardCharsets.UTF_8);
        String[] lines = manifest.split("\\n");
        StringBuilder changed = new StringBuilder();
        for (String line : lines) {
            if (line.startsWith("ENTRY\tM\t")) {
                String[] fields = line.split("\t");
                line = "ENTRY\tM\t\t\t" + invalidModel.length + "\t" + sha256Hex(invalidModel);
            }
            if (!line.isEmpty()) changed.append(line).append('\n');
        }
        entries.put("project-model.json", invalidModel);
        entries.put("qx-package/manifest.tsv", changed.toString().getBytes(StandardCharsets.UTF_8));
        int before = store.listProjects().size();

        assertThrows(RuntimeException.class, () -> new ProjectPackageTransfer(store)
                .importProject(new ByteArrayInputStream(writeZipEntries(entries))));
        assertEquals(before, store.listProjects().size());
    }

    private byte[] exportPackage(String projectId) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        new ProjectPackageTransfer(store).exportProject(projectId, output);
        return output.toByteArray();
    }

    private static Map<String, byte[]> readZipEntries(byte[] archive) throws IOException {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        try (ZipInputStream input = new ZipInputStream(new ByteArrayInputStream(archive))) {
            ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                entries.put(entry.getName(), input.readAllBytes());
                input.closeEntry();
            }
        }
        return entries;
    }

    private static byte[] writeZipEntries(Map<String, byte[]> entries) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output)) {
            for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
                zip.putNextEntry(new ZipEntry(entry.getKey()));
                zip.write(entry.getValue());
                zip.closeEntry();
            }
        }
        return output.toByteArray();
    }

    private static String base64Url(String value) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    private static String sha256Hex(byte[] value) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(value);
        StringBuilder result = new StringBuilder();
        for (byte item : digest) result.append(String.format("%02x", item & 0xff));
        return result.toString();
    }

    @Test
    public void projectPackageRoundTripPreservesFilesDirectoriesHistoryAndRebindsModel() throws Exception {
        LocalProject original = store.createProject("حزمة QX");
        store.createProjectDirectory(original.getId(), "src");
        store.createProjectDirectory(original.getId(), "empty");
        store.createProjectFile(original.getId(), "src/app.qx");
        store.saveProjectFile(original.getId(), "src/app.qx", "نسخة أولى");
        store.saveProjectFile(original.getId(), "src/app.qx", "نسخة حالية");
        store.saveSource(original.getId(), "# main source\n");
        String modelDigest = projectModelDigest(original.getId(), 1, "Model test", "android");
        store.saveProjectModel(original.getId(),
                projectModelJson(original.getId(), modelDigest.substring(7), 1, "approved",
                        modelDigest.substring(7)), null);

        ByteArrayOutputStream archive = new ByteArrayOutputStream();
        ProjectPackageResult exported = new ProjectPackageTransfer(store)
                .exportProject(original.getId(), archive);
        assertEquals(2, exported.getFileCount());
        assertTrue(exported.getDirectoryCount() >= 2);
        assertTrue(exported.getRevisionCount() >= 2);

        ProjectPackageResult imported = new ProjectPackageTransfer(store)
                .importProject(new ByteArrayInputStream(archive.toByteArray()));
        assertFalse(original.getId().equals(imported.getProjectId()));
        assertEquals("حزمة QX", imported.getTitle());
        assertEquals("# main source\n", store.readSource(imported.getProjectId()));
        assertEquals("نسخة حالية", store.readProjectFile(imported.getProjectId(), "src/app.qx"));
        assertTrue(store.listRevisions(imported.getProjectId(), "src/app.qx").stream()
                .anyMatch(revision -> store.readRevision(imported.getProjectId(), "src/app.qx",
                        revision.getFileName()).equals("نسخة أولى")));
        assertTrue(store.listProjectEntries(imported.getProjectId()).stream()
                .anyMatch(entry -> entry.getName().equals("empty") && entry.isDirectory()));

        String importedModel = store.readProjectModel(imported.getProjectId());
        assertTrue(importedModel.contains("\"projectId\":\"" + imported.getProjectId() + "\""));
        assertTrue(importedModel.contains("\"status\":\"draft\""));
        assertTrue(importedModel.contains("\"approval\":null"));
        assertTrue(store.readApprovedProjectModel(imported.getProjectId()) == null);
    }

    @Test
    public void projectPackageRejectsTamperedPayloadBeforeCreatingAnyProject() throws Exception {
        LocalProject original = store.createProject("tamper source");
        ByteArrayOutputStream archive = new ByteArrayOutputStream();
        new ProjectPackageTransfer(store).exportProject(original.getId(), archive);

        ByteArrayOutputStream tampered = new ByteArrayOutputStream();
        try (ZipInputStream input = new ZipInputStream(new ByteArrayInputStream(archive.toByteArray()));
             ZipOutputStream output = new ZipOutputStream(tampered)) {
            ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                byte[] bytes = input.readAllBytes();
                output.putNextEntry(new ZipEntry(entry.getName()));
                if (entry.getName().equals("files/main.qx")) {
                    bytes = "# tampered".getBytes(java.nio.charset.StandardCharsets.UTF_8);
                }
                output.write(bytes);
                output.closeEntry();
                input.closeEntry();
            }
        }
        int before = store.listProjects().size();
        assertThrows(IllegalArgumentException.class, () ->
                new ProjectPackageTransfer(store).importProject(
                        new ByteArrayInputStream(tampered.toByteArray())));
        assertEquals(before, store.listProjects().size());
    }

    static String projectModelJson(String projectId, String digest, long revision,
                                           String status, String approvalDigest) {
        return projectModelJson(projectId, digest, revision, status, approvalDigest, "Model test", "android");
    }

    static String projectModelJson(String projectId, String digest, long revision,
                                           String status, String approvalDigest, String title, String target) {
        String approval = approvalDigest == null ? "null" :
                "{\"digest\":\"sha256:" + approvalDigest + "\"}";
        String targetJson = target == null ? "null" : "\"" + target + "\"";
        return "{\"schemaVersion\":\"1.0.0\",\"projectId\":\"" + projectId +
                "\",\"revision\":" + revision + ",\"title\":" + jsonString(title) + "," +
                "\"description\":\"Stored project model\",\"requirements\":[],\"pages\":[], " +
                "\"dataRequirements\":[],\"integrationRequirements\":[],\"openQuestions\":[], " +
                "\"target\":" + targetJson + ",\"status\":\"" + status +
                "\",\"digest\":\"sha256:" + digest + "\",\"approval\":" + approval + "}";
    }

}
