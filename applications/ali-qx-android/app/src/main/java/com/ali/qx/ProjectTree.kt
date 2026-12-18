package com.ali.qx

data class ProjectTreeNode(
    val name: String,
    val path: String,
    val isDirectory: Boolean,
    val children: List<ProjectTreeNode>
)

/** Builds a deterministic nested tree from validated, project-relative storage entries. */
object ProjectTreeBuilder {
    private class MutableNode(
        val name: String,
        val path: String,
        var isDirectory: Boolean
    ) {
        val children = linkedMapOf<String, MutableNode>()
    }

    @JvmStatic
    fun build(entries: List<LocalProjectEntry>): List<ProjectTreeNode> {
        val root = MutableNode("", "", true)
        entries.sortedBy { it.name }.forEach { entry ->
            val segments = entry.name.split('/')
            var parent = root
            segments.forEachIndexed { index, segment ->
                val path = if (parent.path.isEmpty()) segment else "${parent.path}/$segment"
                val directory = index < segments.lastIndex || entry.isDirectory
                val child = parent.children.getOrPut(segment) {
                    MutableNode(segment, path, directory)
                }
                require(child.isDirectory == directory || index < segments.lastIndex) {
                    "تعارض في بنية شجرة ملفات المشروع"
                }
                if (directory) child.isDirectory = true
                parent = child
            }
        }
        fun freeze(node: MutableNode): ProjectTreeNode = ProjectTreeNode(
            node.name,
            node.path,
            node.isDirectory,
            node.children.values
                .sortedWith(compareBy<MutableNode> { if (it.isDirectory) 0 else 1 }.thenBy { it.name })
                .map(::freeze)
        )
        return root.children.values
            .sortedWith(compareBy<MutableNode> { if (it.isDirectory) 0 else 1 }.thenBy { it.name })
            .map(::freeze)
    }
}
