package com.ali.qx;

import org.json.JSONArray;
import org.json.JSONObject;

/** Converts a successful qx_project_list MCP response into an explicit user-facing summary. */
final class TermuxMcpProjectListSummary {
    private TermuxMcpProjectListSummary() {}

    static String summarize(JSONObject response) {
        if (response == null) {
            return "تعذر قراءة استجابة قائمة مشاريع Termux.";
        }
        if (response.optBoolean("isError")) {
            return "فشل استدعاء qx_project_list عبر MCP.";
        }

        JSONArray projects = response.optJSONArray("structuredContent");
        if (projects == null) {
            JSONArray content = response.optJSONArray("content");
            String text = content == null || content.length() == 0
                    ? null
                    : content.optJSONObject(0) == null
                        ? null
                        : content.optJSONObject(0).optString("text", null);
            if (text != null) {
                try {
                    projects = new JSONArray(text);
                } catch (Exception ignored) {
                    // Keep the distinction between a successful call and an unreadable payload.
                }
            }
        }

        if (projects == null) {
            return "نجح استدعاء qx_project_list، لكن تعذر تفسير قائمة المشاريع المستلمة.";
        }
        if (projects.length() == 0) {
            return "نجح استدعاء qx_project_list عبر Termux MCP، لكن لا توجد مشاريع معتمدة ومسجلة في سجل Termux حالياً.";
        }

        StringBuilder summary = new StringBuilder()
                .append("نجح استدعاء qx_project_list عبر Termux MCP. عدد المشاريع المسجلة: ")
                .append(projects.length()).append('.');
        int shown = Math.min(projects.length(), 10);
        for (int index = 0; index < shown; index++) {
            JSONObject project = projects.optJSONObject(index);
            if (project == null) continue;
            String title = project.optString("title", "").trim();
            String projectId = project.optString("projectId", "").trim();
            summary.append("\\n• ")
                    .append(title.isEmpty() ? projectId : title);
            if (!projectId.isEmpty() && !projectId.equals(title)) {
                summary.append(" (").append(projectId).append(')');
            }
        }
        if (projects.length() > shown) {
            summary.append("\\n... و").append(projects.length() - shown).append(" مشاريع أخرى.");
        }
        return summary.toString();
    }
}
