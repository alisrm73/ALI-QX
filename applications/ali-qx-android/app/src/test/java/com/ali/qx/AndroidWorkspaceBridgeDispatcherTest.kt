package com.ali.qx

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
        val response = dispatcher.dispatch(request("/v1/projects", token = "b".repeat(43)))
        assertEquals(401, response.status)
        assertEquals("workspace_unauthorized", response.body["error"])
    }

    @Test
    fun listsOnlyProjectsWithAValidApprovedManifest() {
        store.createProject("Unapproved project")
        val response = dispatcher.dispatch(request("/v1/projects"))
        assertEquals(200, response.status)
        assertTrue((response.body["projects"] as List<*>).isEmpty())
    }

    @Test
    fun refusesToReadFilesFromAnUnapprovedProject() {
        val project = store.createProject("Unapproved project")
        val response = dispatcher.dispatch(
            request("/v1/projects/${project.id}/file?path=main.qx")
        )
        assertEquals(403, response.status)
        assertEquals("workspace_project_not_approved", response.body["error"])
    }

    @Test
    fun rejectsWriteMethodsAndPathTraversal() {
        val write = dispatcher.dispatch(
            request("/v1/projects", method = "POST", bodyPresent = true)
        )
        assertEquals(405, write.status)
        val traversal = dispatcher.dispatch(request("/v1/projects/../../etc/passwd"))
        assertTrue(traversal.status in 400..404)
    }

    private fun request(
        path: String,
        token: String = this.token,
        method: String = "GET",
        bodyPresent: Boolean = false
    ) = AndroidWorkspaceBridgeRequest(token, method, path, bodyPresent)
}
