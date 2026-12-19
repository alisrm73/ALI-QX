package com.ali.qx

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.nio.file.Files

class AndroidWorkspaceBridgeDispatcherTest {
    private lateinit var root: java.io.File
    private lateinit var store: ProjectStore
    private lateinit var dispatcher: AndroidWorkspaceBridgeDispatcher
    private val token = "a".repeat(43)

    @Before
    fun setUp() {
        root = Files.createTempDirectory("qx-native-workspace").toFile()
        store = ProjectStore(root)
        dispatcher = AndroidWorkspaceBridgeDispatcher(store, token)
    }

    @After
    fun tearDown() {
        root.deleteRecursively()
    }

    @Test
    fun rejectsRequestsWithoutTheSessionToken() {
        val response = dispatcher.handle(
            JSONObject().put("method", "GET").put("path", "/v1/projects")
                .put("token", "b".repeat(43)).toString()
        )
        assertEquals(401, response.getInt("status"))
        assertEquals("workspace_unauthorized", response.getJSONObject("body").getString("error"))
    }

    @Test
    fun listsOnlyProjectsWithAValidApprovedManifest() {
        store.createProject("Unapproved project")
        val response = dispatcher.handle(request("/v1/projects"))
        assertEquals(200, response.getInt("status"))
        assertEquals(0, response.getJSONObject("body").getJSONArray("projects").length())
    }

    @Test
    fun refusesToReadFilesFromAnUnapprovedProject() {
        val project = store.createProject("Unapproved project")
        val response = dispatcher.handle(request("/v1/projects/${project.id}/file?path=main.qx"))
        assertEquals(403, response.getInt("status"))
        assertEquals("workspace_project_not_approved", response.getJSONObject("body").getString("error"))
    }

    @Test
    fun rejectsWriteMethodsAndPathTraversal() {
        val write = dispatcher.handle(
            JSONObject().put("token", token).put("method", "POST")
                .put("path", "/v1/projects").put("body", JSONObject()).toString()
        )
        assertEquals(405, write.getInt("status"))
        val traversal = dispatcher.handle(request("/v1/projects/../../etc/passwd"))
        assertTrue(traversal.getInt("status") in 400..404)
    }

    private fun request(path: String): String =
        JSONObject().put("token", token).put("method", "GET").put("path", path).toString()
}
