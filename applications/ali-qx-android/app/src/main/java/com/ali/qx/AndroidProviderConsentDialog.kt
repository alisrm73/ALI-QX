package com.ali.qx

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Native, fail-closed per-request consent presenter.
 *
 * Call requestConsent only from a worker thread. The UI shows the exact outbound messages and
 * request metadata; accepting returns a grant bound to the reviewed request ID and digest.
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

        activity.runOnUiThread {
            if (completed.count == 0L || activity.isFinishing || activity.isDestroyed) {
                completed.countDown()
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
                append("رقم الطلب: ").append(review.requestId).append('\n')
                append("المهلة القصوى: ").append(review.timeoutMs).append(" ms").append('\n')
                append("أقصى حجم للرد: ").append(review.maxResponseBytes).append(" bytes").append('\n')
                append("\nملخص البيانات التي ستغادر الجهاز:\n")
                append(review.dataSummary)
                append("\n\nالرسائل المرسلة حرفياً:\n")
                review.messages.forEachIndexed { index, message ->
                    append("\n[")
                    append(index + 1)
                    append("] ")
                    append(if (message.role == "user") "المستخدم" else "المساعد")
                    append("\n")
                    append(message.content)
                    append("\n")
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
                .setNegativeButton("إلغاء") { _, _ ->
                    result.set(null)
                    completed.countDown()
                }
                .setPositiveButton("أوافق على إرسال هذه الرسائل") { _, _ ->
                    result.set(
                        ProviderConsentGrant(
                            requestId = review.requestId,
                            payloadDigest = review.payloadDigest,
                            approved = true
                        )
                    )
                    completed.countDown()
                }
                .create()
            dialog.setOnCancelListener {
                result.set(null)
                completed.countDown()
            }
            dialogRef.set(dialog)
            dialog.show()
        }

        val finished = try {
            completed.await(CONSENT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        }
        if (!finished) {
            Handler(Looper.getMainLooper()).post { dialogRef.get()?.dismiss() }
            return null
        }
        return result.get()
    }

    private fun dp(value: Int): Int =
        (value * activity.resources.displayMetrics.density).toInt()

    private companion object {
        const val CONSENT_TIMEOUT_SECONDS = 60L
    }
}
