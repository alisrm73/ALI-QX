package com.ali.qx;

/** Bounded, dependency-free line diff for two local QX source snapshots. */
public final class RevisionDiff {
    private static final int MAX_CONTENT_CHARS = 200_000;
    private static final int MAX_LINES = 600;
    private static final long MAX_MATRIX_CELLS = 300_000L;
    private static final int MAX_OUTPUT_CHARS = 24_000;

    private RevisionDiff() { }

    public static final class Result {
        private final int addedLines;
        private final int removedLines;
        private final String diffText;
        private final boolean truncated;

        private Result(int addedLines, int removedLines, String diffText, boolean truncated) {
            this.addedLines = addedLines;
            this.removedLines = removedLines;
            this.diffText = diffText;
            this.truncated = truncated;
        }

        public int getAddedLines() { return addedLines; }
        public int getRemovedLines() { return removedLines; }
        public String getDiffText() { return diffText; }
        public boolean getTruncated() { return truncated; }
    }

    public static Result compare(String firstContent, String secondContent) {
        if (firstContent == null || secondContent == null) {
            throw new IllegalArgumentException("محتوى النسخة غير متاح");
        }
        if (firstContent.length() > MAX_CONTENT_CHARS || secondContent.length() > MAX_CONTENT_CHARS) {
            throw new IllegalArgumentException("حجم النسخة أكبر من حد المقارنة الآمن");
        }
        String[] first = toLines(firstContent);
        String[] second = toLines(secondContent);
        if (first.length > MAX_LINES || second.length > MAX_LINES ||
                (long) first.length * (long) second.length > MAX_MATRIX_CELLS) {
            throw new IllegalArgumentException("عدد أسطر النسخ أكبر من حد المقارنة الآمن");
        }

        int[][] lcs = new int[first.length + 1][second.length + 1];
        for (int i = first.length - 1; i >= 0; i--) {
            for (int j = second.length - 1; j >= 0; j--) {
                lcs[i][j] = first[i].equals(second[j])
                        ? lcs[i + 1][j + 1] + 1
                        : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
            }
        }

        int added = 0;
        int removed = 0;
        boolean truncated = false;
        StringBuilder output = new StringBuilder();
        int i = 0;
        int j = 0;
        while (i < first.length || j < second.length) {
            if (i < first.length && j < second.length && first[i].equals(second[j])) {
                i++;
                j++;
            } else if (i < first.length &&
                    (j == second.length || lcs[i + 1][j] >= lcs[i][j + 1])) {
                removed++;
                truncated |= !appendLine(output, "- L" + (i + 1) + ": " + first[i]);
                i++;
            } else {
                added++;
                truncated |= !appendLine(output, "+ L" + (j + 1) + ": " + second[j]);
                j++;
            }
        }
        return new Result(added, removed, output.toString(), truncated);
    }

    private static String[] toLines(String content) {
        String normalized = content.replace("\r\n", "\n");
        if (normalized.isEmpty()) return new String[0];
        String[] lines = normalized.split("\n", -1);
        int count = lines.length;
        if (normalized.endsWith("\n")) count--;
        return java.util.Arrays.copyOf(lines, count);
    }

    private static boolean appendLine(StringBuilder output, String line) {
        if (output.length() + line.length() + 1 > MAX_OUTPUT_CHARS) return false;
        output.append(line).append('\n');
        return true;
    }
}
