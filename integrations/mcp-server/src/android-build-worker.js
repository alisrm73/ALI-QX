import { executeAndroidBuildJob } from "./android-build-jobs.js";

const jobDirectory = process.argv[2];
if (!jobDirectory) {
  process.stderr.write("QX_ANDROID_JOB_DIRECTORY_REQUIRED\n");
  process.exitCode = 2;
} else {
  try {
    await executeAndroidBuildJob({ jobDirectory });
  } catch (error) {
    process.stderr.write(String(error?.code ?? "QX_ANDROID_BUILD_WORKER_FAILED") + "\n");
    process.exitCode = 1;
  }
}
