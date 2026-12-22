package com.ali.qx;

import static org.junit.Assert.assertEquals;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public final class TermuxMcpProjectListSummaryTest {
    @Test public void reportsSuccessfulEmptyProjectRegistry() throws Exception {
        JSONObject response = new JSONObject()
                .put("isError", false)
                .put("structuredContent", new JSONArray())
                .put("content", new JSONArray().put(new JSONObject().put("text", "[]")));

        assertEquals(
                "نجح استدعاء qx_project_list عبر Termux MCP، لكن لا توجد مشاريع معتمدة ومسجلة في سجل Termux حالياً.",
                TermuxMcpProjectListSummary.summarize(response));
    }

    @Test public void parsesTextOnlyEmptyProjectList() throws Exception {
        JSONObject response = new JSONObject()
                .put("isError", false)
                .put("content", new JSONArray().put(new JSONObject().put("text", "[]")));

        assertEquals(
                "نجح استدعاء qx_project_list عبر Termux MCP، لكن لا توجد مشاريع معتمدة ومسجلة في سجل Termux حالياً.",
                TermuxMcpProjectListSummary.summarize(response));
    }

    @Test public void reportsProjectsWhenPresent() throws Exception {
        JSONArray projects = new JSONArray()
                .put(new JSONObject().put("projectId", "demo-1").put("title", "Demo Project"));
        JSONObject response = new JSONObject()
                .put("isError", false)
                .put("structuredContent", projects);

        String summary = TermuxMcpProjectListSummary.summarize(response);
        org.junit.Assert.assertTrue(summary.contains("عدد المشاريع المسجلة: 1"));
        org.junit.Assert.assertTrue(summary.contains("Demo Project"));
        org.junit.Assert.assertTrue(summary.contains("demo-1"));
    }

    @Test public void doesNotCallUnreadablePayloadAnEmptyList() throws Exception {
        JSONObject response = new JSONObject()
                .put("isError", false)
                .put("content", new JSONArray().put(new JSONObject().put("text", "not-json")));

        assertEquals(
                "نجح استدعاء qx_project_list، لكن تعذر تفسير قائمة المشاريع المستلمة.",
                TermuxMcpProjectListSummary.summarize(response));
    }

    @Test public void distinguishesMcpToolError() throws Exception {
        JSONObject response = new JSONObject().put("isError", true);
        assertEquals(
                "فشل استدعاء qx_project_list عبر MCP.",
                TermuxMcpProjectListSummary.summarize(response));
    }
}
