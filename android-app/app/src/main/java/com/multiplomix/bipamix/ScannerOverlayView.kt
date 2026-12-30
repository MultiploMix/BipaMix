package com.multiplomix.bipamix

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View

class ScannerOverlayView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#66000000")
        style = Paint.Style.FILL
    }

    private val cornerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#F97316")
        style = Paint.Style.STROKE
        strokeWidth = 7f
        strokeCap = Paint.Cap.ROUND
    }

    private val laserPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#CCEA580C")
        style = Paint.Style.STROKE
        strokeWidth = 4f
    }

    private val flashPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.TRANSPARENT
        style = Paint.Style.STROKE
        strokeWidth = 14f
    }

    private val boxRect = RectF()
    private var laserProgress = 0f
    private var laserDir = 1f
    private var flashUntilMs = 0L
    private var flashColor = Color.parseColor("#10B981")

    fun flash(colorHex: String, durationMs: Long = 340L) {
        flashColor = Color.parseColor(colorHex)
        flashUntilMs = System.currentTimeMillis() + durationMs
        postInvalidateOnAnimation()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        val boxW = (w * 0.78f).coerceAtMost(h * 0.85f)
        val boxH = (h * 0.56f).coerceAtMost(boxW * 0.72f)
        val left = (w - boxW) / 2f
        val top = (h - boxH) / 2f
        val right = left + boxW
        val bottom = top + boxH
        boxRect.set(left, top, right, bottom)

        // Escurece área externa à mira
        canvas.drawRect(0f, 0f, w, top, scrimPaint)
        canvas.drawRect(0f, bottom, w, h, scrimPaint)
        canvas.drawRect(0f, top, left, bottom, scrimPaint)
        canvas.drawRect(right, top, w, bottom, scrimPaint)

        // Cantos em L da mira
        val cornerLen = (boxW * 0.12f).coerceIn(26f, 54f)
        val activeFlash = System.currentTimeMillis() < flashUntilMs
        cornerPaint.color = if (activeFlash) flashColor else Color.parseColor("#F97316")

        // Top-Left
        canvas.drawLine(left, top + cornerLen, left, top, cornerPaint)
        canvas.drawLine(left, top, left + cornerLen, top, cornerPaint)
        // Top-Right
        canvas.drawLine(right - cornerLen, top, right, top, cornerPaint)
        canvas.drawLine(right, top, right, top + cornerLen, cornerPaint)
        // Bottom-Left
        canvas.drawLine(left, bottom - cornerLen, left, bottom, cornerPaint)
        canvas.drawLine(left, bottom, left + cornerLen, bottom, cornerPaint)
        // Bottom-Right
        canvas.drawLine(right - cornerLen, bottom, right, bottom, cornerPaint)
        canvas.drawLine(right, bottom - cornerLen, right, bottom, cornerPaint)

        if (activeFlash) {
            flashPaint.color = flashColor
            canvas.drawRoundRect(boxRect, 14f, 14f, flashPaint)
        }

        // Laser animado suave
        laserProgress += 0.018f * laserDir
        if (laserProgress >= 1f) {
            laserProgress = 1f
            laserDir = -1f
        } else if (laserProgress <= 0f) {
            laserProgress = 0f
            laserDir = 1f
        }
        val laserY = top + 14f + (boxH - 28f) * laserProgress
        canvas.drawLine(left + 16f, laserY, right - 16f, laserY, laserPaint)

        postInvalidateDelayed(24L)
    }
}
