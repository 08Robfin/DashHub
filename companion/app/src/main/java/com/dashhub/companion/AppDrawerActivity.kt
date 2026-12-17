package com.dashhub.companion

import android.content.ComponentName
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Bundle
import android.text.InputType
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.BaseAdapter
import android.widget.GridView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.annotation.AttrRes
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.widget.TextViewCompat
import androidx.core.widget.doAfterTextChanged
import com.google.android.material.card.MaterialCardView
import com.google.android.material.color.MaterialColors
import com.google.android.material.textfield.TextInputEditText
import com.google.android.material.textfield.TextInputLayout
import java.text.Collator
import java.text.Normalizer
import java.util.concurrent.Executors
import com.google.android.material.R as M
import androidx.appcompat.R as A

class AppDrawerActivity : AppCompatActivity() {
    private class App(val label: String, val key: String, val component: ComponentName, val icon: Drawable)

    private val worker = Executors.newSingleThreadExecutor()
    private var apps = listOf<App>()
    private var shown = listOf<App>()
    private var query = ""
    private lateinit var grid: GridView
    private lateinit var none: TextView

    private val adapter = object : BaseAdapter() {
        override fun getCount() = shown.size
        override fun getItem(position: Int): Any = shown[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val cell = convertView as? LinearLayout ?: cell()
            val app = shown[position]
            (cell.getChildAt(0) as ImageView).setImageDrawable(app.icon)
            (cell.getChildAt(1) as TextView).text = app.label
            return cell
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        val short = resources.configuration.screenHeightDp < 480
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(color(M.attr.colorSurface))
            // Takes the first focus so the keyboard stays closed until someone taps the search field.
            isFocusableInTouchMode = true
        }
        val top = LinearLayout(this).apply {
            orientation = if (short) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            setPadding(dp(16), dp(12), dp(16), dp(8))
        }
        top.addView(search(), if (short) LinearLayout.LayoutParams(0, -2, 3f) else LinearLayout.LayoutParams(-1, -2))
        top.addView(settingsBar(), if (short) LinearLayout.LayoutParams(0, -2, 2f).apply { marginStart = dp(12) }
            else LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) })
        root.addView(top, LinearLayout.LayoutParams(-1, -2))
        none = TextView(this).apply {
            TextViewCompat.setTextAppearance(this, M.style.TextAppearance_Material3_BodyLarge)
            setTextColor(color(M.attr.colorOnSurfaceVariant))
            setText(R.string.apps_none)
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(32), dp(24), 0)
            visibility = View.GONE
        }
        root.addView(none, LinearLayout.LayoutParams(-1, -2))
        grid = GridView(this).apply {
            numColumns = GridView.AUTO_FIT
            columnWidth = dp(88)
            stretchMode = GridView.STRETCH_COLUMN_WIDTH
            verticalSpacing = dp(4)
            clipToPadding = false
            isDrawSelectorOnTop = true
            selector = selectorDrawable()
            adapter = this@AppDrawerActivity.adapter
            setOnItemClickListener { _, _, position, _ -> launch(shown[position]) }
        }
        root.addView(grid, LinearLayout.LayoutParams(-1, 0, 1f))
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(safe.left, safe.top, safe.right, 0)
            grid.setPadding(dp(8), dp(4), dp(8), safe.bottom + dp(16))
            insets
        }
        setContentView(root)
        root.requestFocus()
    }

    override fun onResume() {
        super.onResume()
        val manager = packageManager
        worker.execute {
            val collator = Collator.getInstance()
            val found = manager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                .filter { it.activityInfo.packageName != packageName }
                .map {
                    val label = it.loadLabel(manager).toString()
                    App(label, fold(label), ComponentName(it.activityInfo.packageName, it.activityInfo.name), it.loadIcon(manager))
                }
                .sortedWith { a, b -> collator.compare(a.label, b.label) }
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                apps = found
                filter()
            }
        }
    }

    override fun onDestroy() {
        worker.shutdownNow()
        super.onDestroy()
    }

    private fun filter() {
        val wanted = fold(query.trim())
        shown = if (wanted.isEmpty()) apps else apps.filter { wanted in it.key }
        adapter.notifyDataSetChanged()
        none.visibility = if (shown.isEmpty() && apps.isNotEmpty()) View.VISIBLE else View.GONE
    }

    private fun fold(value: String) = Normalizer.normalize(value, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()

    private fun launch(app: App) {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(app.component)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        if (runCatching { startActivity(intent) }.isSuccess) finish()
    }

    private fun search() = TextInputLayout(this, null, M.attr.textInputOutlinedStyle).apply {
        isHintEnabled = false
        startIconDrawable = getDrawable(R.drawable.ic_search)
        endIconMode = TextInputLayout.END_ICON_CLEAR_TEXT
        val corner = dp(28).toFloat()
        setBoxCornerRadii(corner, corner, corner, corner)
        boxBackgroundColor = color(M.attr.colorSurfaceContainerHigh)
        boxStrokeColor = color(A.attr.colorPrimary)
        addView(TextInputEditText(context).apply {
            id = android.R.id.input
            setHint(R.string.apps_search)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            isSingleLine = true
            minHeight = dp(56)
            doAfterTextChanged {
                query = it?.toString().orEmpty()
                filter()
            }
            setOnEditorActionListener { view, action, _ ->
                if (action != EditorInfo.IME_ACTION_SEARCH) return@setOnEditorActionListener false
                getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(view.windowToken, 0)
                true
            }
        })
    }

    private fun settingsBar() = MaterialCardView(this).apply {
        radius = dp(20).toFloat()
        cardElevation = 0f
        strokeWidth = 0
        setCardBackgroundColor(color(M.attr.colorSurfaceContainer))
        isClickable = true
        isFocusable = true
        contentDescription = getString(R.string.apps_settings)
        setOnClickListener {
            startActivity(Intent(this@AppDrawerActivity, MainActivity::class.java).setAction(SETTINGS_ACTION))
            finish()
        }
        addView(LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            addView(ImageView(context).apply { setImageResource(R.drawable.logo) }, LinearLayout.LayoutParams(dp(28), dp(28)))
            addView(TextView(context).apply {
                TextViewCompat.setTextAppearance(this, M.style.TextAppearance_Material3_TitleMedium)
                setTextColor(color(M.attr.colorOnSurface))
                setText(R.string.apps_settings)
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(14); marginEnd = dp(12) })
            addView(ImageView(context).apply {
                setImageResource(R.drawable.ic_chevron)
                imageTintList = ColorStateList.valueOf(color(M.attr.colorOnSurfaceVariant))
            }, LinearLayout.LayoutParams(dp(24), dp(24)))
        })
    }

    private fun cell() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        minimumHeight = dp(104)
        setPadding(dp(6), dp(14), dp(6), dp(10))
        addView(ImageView(context).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO },
            LinearLayout.LayoutParams(dp(48), dp(48)))
        addView(TextView(context).apply {
            TextViewCompat.setTextAppearance(this, M.style.TextAppearance_Material3_BodyMedium)
            setTextColor(color(M.attr.colorOnSurface))
            gravity = Gravity.CENTER_HORIZONTAL
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) })
    }

    // The grid draws one shared selector: a ripple for touch and a ring that shows where keyboard focus is.
    private fun selectorDrawable(): Drawable {
        val corner = dp(16).toFloat()
        val mask = GradientDrawable().apply { setColor(Color.WHITE); cornerRadius = corner }
        val ring = StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), GradientDrawable().apply {
                cornerRadius = corner
                setStroke(dp(2), color(A.attr.colorPrimary))
            })
        }
        return LayerDrawable(arrayOf(RippleDrawable(ColorStateList.valueOf(color(A.attr.colorControlHighlight)), null, mask), ring))
    }

    private fun color(@AttrRes attr: Int) = MaterialColors.getColor(this, attr, Color.MAGENTA)

    private fun dp(value: Int) = (value * resources.displayMetrics.density + 0.5f).toInt()
}
