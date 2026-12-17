package com.ali.qx;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import android.content.ContextWrapper;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Comparator;

public final class ProjectStoreTest {
    private File filesDirectory;
    private ProjectStore store;

    @Before
    public void setUp() throws IOException {
        filesDirectory = Files.createTempDirectory("ali-qx-project-store-test").toFile();
        store = new ProjectStore(new ContextWrapper(null) {
            @Override
            public File getFilesDir() {
                return filesDirectory;
            }
        });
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
        ProjectStore reopened = new ProjectStore(new ContextWrapper(null) {
            @Override public File getFilesDir() { return filesDirectory; }
        });

        assertEquals(original, reopened.readSource(project.getId()));
        assertEquals("main.qx", reopened.listProjectFiles(project.getId()).get(0).getName());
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
    public void mainSourceRevisionHistoryRemainsCompatible() {
        LocalProject project = store.createProject("main revisions");
        String original = store.readSource(project.getId());
        store.saveSource(project.getId(), "updated main source");

        LocalRevision revision = store.listRevisions(project.getId()).get(0);
        assertEquals(original, store.readRevision(project.getId(), revision.getFileName()));
        assertEquals("updated main source", store.readSource(project.getId()));
    }
}
