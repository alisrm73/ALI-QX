package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
import android.app.Application
import android.graphics.Typeface
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Native, fail-closed per-request consent presenter.
 *
 * Call requestConsent only from a worker thread. The UI shows the exact outbound messages and
 * request metadata; accepting returns a grant bound to the reviewed request ID and digest.
 * Activity stop/destroy and the hard timeout all deny the request and dismiss the dialog.
 */
internal class AndroidProviderConsentDialog(
    private val activity: Activity
) : ProviderConsentAuthorizer {
    override fun requestConsent(review: ProviderConsentReview): ProviderConsentGrant? {
        check(Looper.myLooper() != Looper.getMainLooper()) {
            "QX_PROVIDER_CONSENT_MUST_NOT_BLOCK_MAIN_THREAD"
        }

        val result = AtomicReference<ProviderConsentGrant?>(null)
        val dialogRef = AtomicReference<AlertDialog?>(null)
        val completed = CountDownLatch(1)
        val finished = AtomicBoolean(false)
        val mainHandler = Handler(Looper.getMainLooper())

        fun finish(grant: ProviderConsentGrant?) {
            if (!finished.compareAndSet(false, true)) return
            result.set(grant)
            mainHandler.post {
                dialogRef.get()?.let { dialog ->
                    if (dialog.isShowing) dialog.dismiss()
                }
            }
            completed.countDown()
        }

        val lifecycleCallbacks = object : Application.ActivityLifecycleCallbacks {
            override fun onActivityCreated(owner: Activity, state: Bundle?) = Unit
            override fun onActivityStarted(owner: Activity) = Unit
            override fun onActivityResumed(owner: Activity) = Unit
            override fun onActivityPaused(owner: Activity) = Unit
            override fun onActivitySaveInstanceState(owner: Activity, state: Bundle) = Unit
            override fun onActivityStopped(owner: Activity) {
                if (owner === activity) finish(null)
            }
            override fun onActivityDestroyed(owner: Activity) {
                if (owner === activity) finish(null)
            }
        }

        val application = activity.application
        application.registerActivityLifecycleCallbacks(lifecycleCallbacks)
        val timeout = Runnable { finish(null) }
        mainHandler.postDelayed(timeout, CONSENT_TIMEOUT_MS)

        try {
            activity.runOnUiThread {
                if (finished.get() || activity.isFinishing || activity.isDestroyed ||
                    !activity.window.decorView.isShown) {
                    finish(null)
                    return@runOnUiThread
                }

                val content = LinearLayout(activity).apply {
                    orientation = LinearLayout.VERTICAL
                    layoutDirection = ViewGroup.LAYOUT_DIRECTION_RTL
                    setPadding(dp(18), dp(12), dp(18), dp(12))
                }
                val scroll = ScrollView(activity).apply {
                    isFillViewport = true
                    addView(content)
                }
                val details = buildString {
                    append("المزوّد: ").append(review.providerId).append('\n')
                    append("النموذج: ").append(review.modelId).append('\n')
                    review.endpointIdentity?.let { append("الوجهة: ").append(it).append('\n') }
                    append("رقم الطلب: ").append(review.requestId).append('\n')
                    append("المهلة القصوى: ").append(review.timeoutMs).append(" ms").append('\n')
                    append("أقصى حجم للرد: ").append(review.maxResponseBytes).append(" bytes").append('\n')
                    append("الحد الأقصى لرموز الإجابة: ").append(review.maxCompletionTokens).append('\n')
                    append("\nملخص البيانات التي ستغادر الجهاز:\n")
                    append(review.dataSummary)
                    append("\n\nالرسائل المرسلة حرفياً:\n")
                    review.messages.forEachIndexed { index, message ->
                        append("\n[").append(index + 1).append("] ")
                        append(if (message.role == "user") "المستخدم" else "المساعد")
                        append("\n").append(message.content).append("\n")
                    }
                }
                content.addView(TextView(activity).apply {
                    text = details
                    textSize = 14f
                    setTextColor(0xff0b1329.toInt())
                    gravity = Gravity.END
                    textDirection = TextView.TEXT_DIRECTION_FIRST_STRONG
                    typeface = Typeface.DEFAULT
                    setTextIsSelectable(true)
                    setPadding(0, dp(4), 0, dp(4))
                }, LinearLayout.LayoutParams(-1, -2))

                val dialog = AlertDialog.Builder(activity)
                    .setTitle("موافقة على إرسال طلب خارجي")
                    .setView(scroll)
                    .setNegativeButton("إلغاء") { _, _ -> finish(null) }
                    .setPositiveButton("أوافق على إرسال هذه الرسائل") { _, _ ->
                        finish(
                            ProviderConsentGrant(
                                requestId = review.requestId,
                                payloadDigest = review.payloadDigest,
                                approved = true
                            )
                        )
                    }
                    .create()
                dialog.setOnCancelListener { finish(null) }
                dialog.setOnDismissListener {
                    if (!finished.get()) finish(null)
                }
                dialogRef.set(dialog)
                if (!finished.get() && !activity.isFinishing && !activity.isDestroyed) {
                    dialog.show()
                } else {
                    finish(null)
                }
            }

            val completedInTime = try {
                completed.await(CONSENT_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                finish(null)
                false
            }
            if (!completedInTime) finish(null)
            return result.get()
        } finally {
            mainHandler.removeCallbacks(timeout)
            mainHandler.post { application.unregisterActivityLifecycleCallbacks(lifecycleCallbacks) }
            if (!finished.get()) finish(null)
        }
    }

    private fun dp(value: Int): Int =
        (value * activity.resources.displayMetrics.density).toInt()

    private companion object {
        const val CONSENT_TIMEOUT_MS = 60_000L
    }
}
