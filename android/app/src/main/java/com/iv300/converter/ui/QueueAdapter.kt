package com.iv300.converter.ui

import android.graphics.Color
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import com.google.android.material.card.MaterialCardView
import com.google.android.material.progressindicator.LinearProgressIndicator
import com.iv300.converter.R
import com.iv300.converter.core.PlexMediaParser
import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.QueueItem
import com.iv300.converter.model.QueueItemStatus

/**
 * Zero-lag Material 3 DiffUtil RecyclerView adapter for the Conversion Queue.
 * Uses partial PAYLOAD_PROGRESS updates so 120Hz UI stays silky-smooth during active transcodes
 * without rebuilding or re-inflating views on every progress tick.
 */
class QueueAdapter(
    private val onRemoveClicked: (QueueItem) -> Unit
) : ListAdapter<QueueItem, QueueAdapter.QueueViewHolder>(DIFF) {

    private var lightMode = false

    fun setLightMode(light: Boolean) {
        if (lightMode == light) return
        lightMode = light
        notifyItemRangeChanged(0, itemCount)
    }

    class QueueViewHolder(itemView: View) : RecyclerView.ViewHolder(itemView) {
        val card: MaterialCardView = itemView as MaterialCardView
        val tvTitle: TextView = itemView.findViewById(R.id.tvItemTitle)
        val tvSpecs: TextView = itemView.findViewById(R.id.tvItemSpecs)
        val tvDest: TextView = itemView.findViewById(R.id.tvItemDest)
        val btnRemove: MaterialButton = itemView.findViewById(R.id.btnItemRemove)
        val piProgress: LinearProgressIndicator = itemView.findViewById(R.id.piItemProgress)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): QueueViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_queue, parent, false)
        return QueueViewHolder(view)
    }

    override fun onBindViewHolder(holder: QueueViewHolder, position: Int) {
        val item = getItem(position)
        holder.tvTitle.text = item.displayName
        holder.card.setCardBackgroundColor(if (lightMode) Color.rgb(241, 245, 249) else Color.argb(230, 3, 4, 7))
        holder.card.strokeColor = if (lightMode) Color.argb(56, 15, 23, 42) else Color.argb(34, 255, 255, 255)
        holder.tvTitle.setTextColor(if (lightMode) Color.rgb(15, 23, 42) else Color.WHITE)
        holder.tvDest.setTextColor(if (lightMode) Color.rgb(100, 116, 139) else Color.rgb(112, 122, 134))
        holder.btnRemove.setTextColor(if (lightMode) Color.rgb(71, 85, 105) else Color.rgb(154, 163, 174))
        holder.piProgress.setIndicatorColor(if (lightMode) Color.rgb(15, 23, 42) else Color.WHITE)
        holder.piProgress.trackColor = if (lightMode) Color.argb(46, 15, 23, 42) else Color.argb(36, 255, 255, 255)
        holder.itemView.animate().cancel()
        if (FluidTouchPhysics.isReducedMotion(holder.itemView)) {
            holder.itemView.alpha = 1f
            holder.itemView.translationY = 0f
        } else {
            holder.itemView.alpha = 0.86f
            holder.itemView.translationY = 8f * holder.itemView.resources.displayMetrics.density
            holder.itemView.animate()
                .alpha(1f)
                .translationY(0f)
                .setDuration(240L)
                .setInterpolator(FluidTouchPhysics.iosDecelInterpolator)
                .withLayer()
                .start()
        }
        bindStatusAndProgress(holder, item)
        holder.btnRemove.setOnClickListener {
            val pos = holder.bindingAdapterPosition
            if (pos != RecyclerView.NO_POSITION && pos < itemCount) {
                onRemoveClicked(getItem(pos))
            }
        }
    }

    override fun onBindViewHolder(
        holder: QueueViewHolder,
        position: Int,
        payloads: MutableList<Any>
    ) {
        if (payloads.contains(PAYLOAD_PROGRESS)) {
            bindStatusAndProgress(holder, getItem(position))
        } else {
            super.onBindViewHolder(holder, position, payloads)
        }
    }

    private fun bindStatusAndProgress(holder: QueueViewHolder, item: QueueItem) {
        val statusStr = when (item.status) {
            QueueItemStatus.PENDING -> "PENDING"
            QueueItemStatus.CONVERTING -> "CONVERTING ${item.progressPct.toInt()}% (${item.speedText})"
            QueueItemStatus.DONE -> "DONE"
            QueueItemStatus.ERROR -> "ERROR: ${item.errorMessage ?: "Failed"}"
            QueueItemStatus.STOPPED -> "STOPPED"
        }
        val mb = item.sizeBytes / (1024.0 * 1024.0)
        val estLabel = if (item.durationMs > 0L) {
            val estBytes = PlexMediaParser.estimateOutputSizeBytes(
                width = item.srcWidth,
                height = item.srcHeight,
                fps = item.srcFps,
                durationMs = item.durationMs,
                cq = 20,
                preset = QualityPreset.BALANCED
            )
            if (estBytes > 0L) {
                val fat32Tag = if (PlexMediaParser.exceedsFat32Limit(estBytes)) " · >4GB FAT32" else ""
                " · Est. ~${PlexMediaParser.formatByteSize(estBytes)}$fat32Tag"
            } else {
                ""
            }
        } else {
            ""
        }
        holder.tvSpecs.text = String.format(
            "%dx%d @ %.0ffps · %.1f MB%s · %s",
            item.srcWidth,
            item.srcHeight,
            item.srcFps,
            mb,
            estLabel,
            statusStr
        )
        holder.tvSpecs.setTextColor(
            when (item.status) {
                QueueItemStatus.DONE -> if (lightMode) Color.rgb(15, 118, 110) else Color.rgb(212, 220, 230)
                QueueItemStatus.ERROR -> if (lightMode) Color.rgb(180, 83, 9) else Color.rgb(255, 176, 0)
                QueueItemStatus.CONVERTING -> if (lightMode) Color.rgb(15, 23, 42) else Color.WHITE
                else -> if (lightMode) Color.rgb(71, 85, 105) else Color.rgb(154, 163, 174)
            }
        )
        holder.tvDest.text = if (item.outputPathLabel.isNotEmpty()) item.outputPathLabel else item.plexRelativePath

        if (item.status == QueueItemStatus.CONVERTING) {
            holder.piProgress.visibility = View.VISIBLE
            holder.piProgress.setProgressCompat(item.progressPct.toInt().coerceIn(0, 100), true)
            holder.btnRemove.isEnabled = false
            holder.btnRemove.alpha = 0.35f
        } else {
            holder.piProgress.visibility = if (item.status == QueueItemStatus.DONE) View.VISIBLE else View.GONE
            if (item.status == QueueItemStatus.DONE) {
                holder.piProgress.setProgressCompat(100, false)
            }
            holder.btnRemove.isEnabled = true
            holder.btnRemove.alpha = 1f
        }
    }

    companion object {
        private const val PAYLOAD_PROGRESS = "progress"

        private val DIFF = object : DiffUtil.ItemCallback<QueueItem>() {
            override fun areItemsTheSame(oldItem: QueueItem, newItem: QueueItem): Boolean =
                oldItem.id == newItem.id

            override fun areContentsTheSame(oldItem: QueueItem, newItem: QueueItem): Boolean =
                oldItem == newItem

            override fun getChangePayload(oldItem: QueueItem, newItem: QueueItem): Any? {
                return if (oldItem.displayName == newItem.displayName &&
                    oldItem.srcWidth == newItem.srcWidth &&
                    (oldItem.progressPct != newItem.progressPct ||
                        oldItem.status != newItem.status ||
                        oldItem.speedText != newItem.speedText ||
                        oldItem.outputPathLabel != newItem.outputPathLabel ||
                        oldItem.errorMessage != newItem.errorMessage)
                ) {
                    PAYLOAD_PROGRESS
                } else {
                    null
                }
            }
        }
    }
}
