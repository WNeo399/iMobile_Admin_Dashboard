<template>
    <!-- Refurbished Device → Pricing (user 2026-12-21; layout reworked
         2026-12-29). The Stock Chat's price list grouped by model: a row per
         storage, a cell per chat grade group (A+ 100% Battery, A, B, C …).
         Each cell is one line — the price box, then the units in stock and
         their cost. A box saves on its own (2026-12-29): once something is
         typed a tick and a cross show beside it — tick or Enter saves that
         price, cross or Esc puts the saved one back; a cleared box removes
         its price. -->
    <div class="app-container pg">
        <!-- The figures, which are also the filters -->
        <div class="pg-top">
            <div v-for="t in tiles" :key="t.key" class="pg-tile" :class="['pg-tile-' + t.key, { 'is-active': filter === t.key }]"
                @click="filter = t.key">
                <div class="pg-tile-n">{{ t.n }}</div>
                <div class="pg-tile-t">
                    <div class="pg-tile-l">{{ t.label }}</div>
                    <div class="pg-tile-s">{{ t.sub }}</div>
                </div>
            </div>
            <div class="pg-facts">
                <div><b class="pg-ok">{{ totals.priced }}</b> {{ $tp('Priced') }}</div>
                <el-tooltip :content="$tp('Units with no grade show Contact us to customers')" placement="top">
                    <div><b>{{ totals.ungraded }}</b> {{ $tp('Ungraded') }}</div>
                </el-tooltip>
                <el-tooltip v-if="totals.notSold" :content="$tp('We do not sell grade D — those units are not shown to customers')" placement="top">
                    <div><b>{{ totals.notSold }}</b> {{ $tp('Grade D (not sold)') }}</div>
                </el-tooltip>
            </div>
            <div class="pg-top-side">
                <span v-if="at" class="pg-muted pg-asof">{{ $tp('Stock as of {t}', { t: fmt(at) }) }}</span>
                <el-button size="small" icon="el-icon-refresh" :loading="loading" :title="at ? $tp('Stock as of {t}', { t: fmt(at) }) : ''" @click="load(true)">{{ $tp('Refresh') }}</el-button>
                <!-- the wholesale stock list (Excel) for customers: stock + saved prices, no costs -->
                <el-button size="small" icon="el-icon-download" :loading="exporting"
                    :title="$tp('The wholesale stock list (Excel) for customers: what is in stock with its price ex GST — no costs')"
                    @click="exportList">{{ $tp('Export stock list') }}</el-button>
            </div>
        </div>

        <el-alert v-if="loaded && !exyonOk" type="warning" :closable="false" show-icon class="pg-alert"
            :title="$tp('Exyon could not be checked — units at Exyon are counted from our register only')" />

        <div class="pg-bar">
            <el-input v-model="search" size="small" clearable class="pg-search" prefix-icon="el-icon-search" :placeholder="$tp('Model')" />
            <div class="pg-chips">
                <span v-for="c in categories" :key="c.key" class="pg-chip" :class="{ 'is-active': category === c.key }"
                    @click="category = c.key">{{ c.label }}<i>{{ c.n }}</i></span>
            </div>
        </div>

        <el-table ref="table" v-loading="loading" :data="flat" size="mini" border :max-height="tableHeight" class="pg-table"
            :row-key="rowKey" :span-method="spanMethod" :row-class-name="rowClass" :empty-text="loaded ? $tp('No models') : ' '">
            <el-table-column :label="$tp('Model')" width="230" class-name="pg-model-col">
                <template slot-scope="s">
                    <div class="pg-model">
                        <span class="pg-model-name">{{ s.row.m.model }}</span>
                        <span v-if="s.row.m.inStock" class="pg-model-qty">{{ $tp('{n} in stock', { n: s.row.m.inStock }) }}</span>
                        <span v-else class="pg-model-qty pg-grey">{{ $tp('Not in stock') }}</span>
                    </div>
                    <div v-if="s.row.m.ungraded || s.row.m.allGrades.length" class="pg-model-tags">
                        <el-tag v-if="s.row.m.ungraded" disable-transitions size="mini" type="info">{{ $tp('{n} ungraded', { n: s.row.m.ungraded }) }}</el-tag>
                        <el-tag v-for="a in s.row.m.allGrades" :key="String(a._id)" disable-transitions size="mini" effect="plain">
                            {{ wildLabel(a) }} {{ money(a.price) }}
                        </el-tag>
                    </div>
                </template>
            </el-table-column>
            <el-table-column :label="$tp('Storage')" width="84" class-name="pg-storage-col">
                <template slot-scope="s"><span :class="{ 'pg-grey': !s.row.qty }">{{ s.row.storage || '—' }}</span></template>
            </el-table-column>
            <el-table-column v-for="(g, gi) in grades" :key="g" min-width="150">
                <template slot="header" slot-scope="{}">
                    <span class="pg-gh">{{ g === 'A+' ? 'A+ 100% Battery' : g }}</span>
                    <span v-if="gradeInfo[g]" class="pg-gh-sub">{{ $tp(gradeInfo[g]) }}</span>
                </template>
                <template slot-scope="s">
                    <div class="pg-cell" :class="cellClass(s.row, g)" :title="cellTitle(s.row, g)">
                        <input v-if="canManage" class="pg-in" :value="cellValue(s.row, g)" :placeholder="cellPlaceholder(s.row, g)"
                            :data-g="gi" inputmode="decimal" :readonly="isBusy(s.row, g)"
                            @input="setDraft(s.row, g, $event.target.value)" @focus="$event.target.select()"
                            @keydown.enter.prevent="onEnter(s.row, g, $event)" @keydown.esc.prevent="cancel(s.row, g)"
                            @keydown.down.prevent="moveInput($event, 1)" @keydown.up.prevent="moveInput($event, -1)">
                        <span v-else class="pg-ro">{{ cellReadOnly(s.row, g) }}</span>
                        <!-- a typed box: tick = save this price, cross = put the saved one
                             back (mousedown is held so the box keeps its focus) -->
                        <span v-if="isBusy(s.row, g)" class="pg-act"><i class="el-icon-loading" /></span>
                        <span v-else-if="draftOf(s.row, g)" class="pg-act">
                            <i class="el-icon-check pg-yes" :class="{ 'is-off': cellBad(s.row, g) }" :title="$tp('Save (Enter)')"
                                @mousedown.prevent @click.stop="commit(s.row, g)" />
                            <i class="el-icon-close pg-no" :title="$tp('Cancel (Esc)')" @mousedown.prevent @click.stop="cancel(s.row, g)" />
                        </span>
                        <span v-else-if="isDone(s.row, g)" class="pg-act pg-saved"><i class="el-icon-check" /></span>
                        <span v-if="cellOf(s.row, g) && cellOf(s.row, g).qty" class="pg-info">
                            <!-- the tick and cross take the place of the count while a box is being changed -->
                            <span v-if="!acting(s.row, g)" class="pg-pcs">{{ $tp('{n} pcs', { n: cellOf(s.row, g).qty }) }}</span>
                            <span v-if="cellCost(s.row, g)" class="pg-cost"><template v-if="!acting(s.row, g)"> · </template>{{ cellCost(s.row, g) }}</span>
                        </span>
                    </div>
                </template>
            </el-table-column>
        </el-table>
    </div>
</template>

<script>
import { saveAs } from 'file-saver'
import { getRefurbPricing, saveRefurbPrices, exportRefurbStockList } from '@/api/refurbPricing'
import { checkPermi } from '@/utils/permission'

const MAX_PRICE = 100000
const num = (v) => Number(String(v).replace(/[$,\s]/g, ''))
// What each grade column covers (the Stock Chat grade groups).
const GRADE_INFO = {
    'A+': 'A+ or A++ with 100% battery',
    A: 'A, A+ and A++',
    B: 'B and B+',
    C: 'C and C+'
}
// The backend's model categories, in its order. 'audio' holds AirPods and
// Apple Pencils, so it reads Accessories.
const CATEGORIES = [
    ['iphone', 'iPhone'], ['ipad', 'iPad'], ['samsung', 'Samsung'], ['pixel', 'Pixel'],
    ['macbook', 'MacBook'], ['watch', 'Watch'], ['audio', 'Accessories'], ['other', 'Other']
]

export default {
    name: 'RefurbishedPricing',
    data() {
        return {
            loading: false,
            loaded: false,
            exporting: false,
            at: null,
            exyonOk: true,
            totals: { units: 0, priced: 0, belowCost: 0, missing: 0, ungraded: 0, hidden: 0, notSold: 0 },
            grades: ['A+', 'A', 'B', 'C'],
            gradeInfo: GRADE_INFO,
            models: [],
            // typed cells, not saved yet: key → { value, model, storage, grade, priceId, own, cost }
            drafts: {},
            // cells whose save is on its way (key → true): a spinner, the box locked
            busy: {},
            // cells saved a moment ago (key → true): a green tick for a second
            done: {},
            // models that stay listed after a save, whatever the tile says — a row
            // must not slide away from under the next box being typed in
            stick: {},
            search: '',
            filter: 'stock',
            category: '',
            // close to the final height from the start; fit() then measures it
            tableHeight: Math.max(320, window.innerHeight - 200)
        }
    },
    computed: {
        canManage() {
            return checkPermi(['refurb:price:manage'])
        },
        // The tiles: units for each figure, and the models its filter shows.
        tiles() {
            const n = { stock: 0, missing: 0, below: 0 }
            for (const m of this.models) {
                if (m.inStock > 0) n.stock += 1
                if (m.missing > 0) n.missing += 1
                if (m.belowCost > 0) n.below += 1
            }
            const models = (c) => this.$tp('{n} models', { n: c })
            return [
                { key: 'stock', n: this.totals.units, label: this.$tp('Units in stock'), sub: models(n.stock) },
                { key: 'missing', n: this.totals.missing, label: this.$tp('No price'), sub: models(n.missing) },
                { key: 'below', n: this.totals.belowCost, label: this.$tp('Below cost'), sub: models(n.below) },
                { key: 'all', n: this.models.length, label: this.$tp('All models'), sub: this.$tp('{n} not in stock', { n: this.models.length - n.stock }) }
            ]
        },
        // the tile's models, before the category and the search
        modelsOfFilter() {
            return this.models.filter(m => {
                if (this.stick[m.key]) return true
                if (this.filter === 'stock') return m.inStock > 0
                if (this.filter === 'missing') return m.missing > 0
                if (this.filter === 'below') return m.belowCost > 0
                return true
            })
        },
        // category chips for what the tile shows (only the ones with models)
        categories() {
            const n = {}
            for (const m of this.modelsOfFilter) n[m.category || 'other'] = (n[m.category || 'other'] || 0) + 1
            const out = [{ key: '', label: this.$tp('All'), n: this.modelsOfFilter.length }]
            for (const [key, label] of CATEGORIES) {
                if (n[key]) out.push({ key, label: key === 'other' || key === 'audio' ? this.$tp(label) : label, n: n[key] })
            }
            return out
        },
        modelsShown() {
            const q = this.search.trim().toLowerCase()
            return this.modelsOfFilter.filter(m => {
                if (this.category && (m.category || 'other') !== this.category) return false
                return !q || m.model.toLowerCase().includes(q)
            })
        },
        // one table row per storage; the Model cell spans the model's rows
        flat() {
            const out = []
            for (const m of this.modelsShown) {
                m.rows.forEach((r, i) => out.push({
                    m,
                    storage: r.storage,
                    storageKey: r.storageKey,
                    cells: r.cells,
                    qty: Object.values(r.cells).reduce((s, c) => s + (c.qty || 0), 0),
                    first: i === 0,
                    span: m.rows.length,
                    last: i === m.rows.length - 1
                }))
            }
            return out
        },
        // boxes typed in and not saved (one being saved doesn't count)
        changeCount() {
            return Object.keys(this.drafts).filter(k => !this.busy[k]).length
        }
    },
    watch: {
        // a tile without the picked category's models: back to every category
        filter() {
            this.stick = {}
            if (this.category && !this.categories.some(c => c.key === this.category)) this.category = ''
        },
        category() { this.stick = {} },
        search() { this.stick = {} },
        exyonOk() { this.$nextTick(this.fit) }
    },
    created() {
        // Loads and saves run one at a time, in the order asked for, so a
        // refresh never lands on top of a save's own refresh.
        this.queue = Promise.resolve()
        this.waiting = 0      // saves not sent yet
        this.unsynced = []    // cells saved on the server, the page not refreshed yet
    },
    mounted() {
        // After the table has applied its first max-height: el-table sets that
        // one on the next tick, and would put it back over a height changed
        // here straight away (the table then stayed 500px tall).
        this.$nextTick(this.fit)
        window.addEventListener('resize', this.fit)
        this.load(false)
    },
    beforeDestroy() {
        window.removeEventListener('resize', this.fit)
    },
    async beforeRouteLeave(to, from, next) {
        if (!this.changeCount) return next()
        try {
            await this.$confirm(this.$tp('You have unsaved prices. Leave without saving?'), this.$tp('Pricing'), { type: 'warning' })
            next()
        } catch (e) {
            next(false)
        }
    },
    methods: {
        // The table fills the window below the bars (el-table's max-height
        // must be a px number).
        fit() {
            const el = this.$refs.table && this.$refs.table.$el
            const top = el ? el.getBoundingClientRect().top : 250
            this.tableHeight = Math.max(320, Math.floor(window.innerHeight - top - 24))
        },
        enqueue(fn) {
            const p = this.queue.then(fn, fn)
            this.queue = p.catch(() => {})
            return p
        },
        // the page's own load (first open, Refresh)
        async load(fresh) {
            this.loading = true
            this.stick = {}
            try {
                await this.enqueue(() => this.fetch(fresh))
            } finally {
                this.loading = false
            }
        },
        // → true when the page now shows what the server has
        async fetch(fresh) {
            try {
                const r = await getRefurbPricing(fresh)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.at = r.at
                this.exyonOk = r.exyonOk !== false
                this.totals = r.totals || this.totals
                this.grades = r.grades && r.grades.length ? r.grades : this.grades
                this.models = r.models || []
                this.loaded = true
                this.$nextTick(this.fit)
                return true
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to load the prices')))
                return false
            }
        },
        // The wholesale stock list workbook. It is built from the SAVED
        // prices, so unsaved boxes are pointed out first.
        async exportList() {
            if (this.changeCount) {
                try {
                    await this.$confirm(this.$tp('{n} changes are not saved yet — the list uses the saved prices. Export anyway?', { n: this.changeCount }), this.$tp('Export stock list'), { type: 'warning' })
                } catch (e) {
                    return
                }
            }
            this.exporting = true
            try {
                await this.queue // prices being saved go into the list
                const data = await exportRefurbStockList()
                const blob = data instanceof Blob ? data : new Blob([data])
                if (blob.type && blob.type.includes('json')) throw new Error(JSON.parse(await blob.text()).message || 'Failed')
                const d = new Date()
                const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
                saveAs(blob, 'iMobile Wholesale Stock List ' + String(d.getDate()).padStart(2, '0') + ' ' + mon + ' ' + d.getFullYear() + '.xlsx')
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to build the stock list')))
            } finally {
                this.exporting = false
            }
        },
        // rows keep their own boxes when the list changes around them
        rowKey(row) {
            return row.m.key + '|' + row.storageKey
        },
        spanMethod({ row, columnIndex }) {
            if (columnIndex !== 0) return [1, 1]
            return row.first ? [row.span, 1] : [0, 0]
        },
        rowClass({ row }) {
            return row.last ? 'pg-row-last' : ''
        },
        key(row, g) {
            return row.m.key + '|' + row.storageKey + '|' + g
        },
        cellOf(row, g) {
            return row.cells[g] || null
        },
        draftOf(row, g) {
            return this.drafts[this.key(row, g)]
        },
        cellValue(row, g) {
            const d = this.draftOf(row, g)
            if (d) return d.value
            const c = this.cellOf(row, g)
            return c && c.price != null ? String(c.price) : ''
        },
        cellPlaceholder(row, g) {
            const c = this.cellOf(row, g)
            if (c && c.inherited) return String(c.inherited.price)
            return c && c.qty ? this.$tp('Set price') : ''
        },
        cellReadOnly(row, g) {
            const c = this.cellOf(row, g)
            if (!c) return ''
            if (c.price != null) return this.money(c.price)
            return c.inherited ? this.money(c.inherited.price) : (c.qty ? this.$tp('Contact us') : '')
        },
        setDraft(row, g, value) {
            const k = this.key(row, g)
            if (this.busy[k]) return
            const c = this.cellOf(row, g)
            const own = c && c.price != null ? c.price : null
            const v = String(value)
            // back to what is saved → not a change
            if ((own == null && !v.trim()) || (own != null && num(v) === own && v.trim() !== '')) {
                this.$delete(this.drafts, k)
                return
            }
            this.$set(this.drafts, k, {
                value: v,
                model: row.m.model,
                storage: row.storage,
                grade: g,
                priceId: c ? c.priceId : null,
                own,
                cost: c ? c.cost : null
            })
        },
        // the price a cell would end up with (typed, own, or from an all-grades row)
        cellPrice(row, g) {
            const d = this.draftOf(row, g)
            const c = this.cellOf(row, g)
            if (d) {
                const v = String(d.value).trim()
                if (!v) return c && c.inherited ? c.inherited.price : null
                const n = num(v)
                return Number.isFinite(n) && n > 0 ? n : null
            }
            if (!c) return null
            return c.price != null ? c.price : c.inherited ? c.inherited.price : null
        },
        // Does the cell's price (typed or saved) sit below the cost of some units?
        cellLow(row, g) {
            const c = this.cellOf(row, g)
            if (!c || !c.qty) return false
            if (!this.draftOf(row, g)) return c.belowCost > 0
            const p = this.cellPrice(row, g)
            return p != null && !!c.cost && p < c.cost.max
        },
        cellClass(row, g) {
            const c = this.cellOf(row, g)
            const d = this.draftOf(row, g)
            const cls = []
            if (d) {
                if (this.cellBad(row, g)) cls.push('pg-bad')
                else cls.push(String(d.value).trim() ? 'pg-changed' : 'pg-removed')
            }
            if (c && c.qty && this.cellPrice(row, g) == null) cls.push('pg-missing')
            if (this.cellLow(row, g)) cls.push('pg-low')
            if (c && c.price == null && c.inherited && !d) cls.push('pg-inherited')
            if (!c || !c.qty) cls.push('pg-nostock')
            return cls
        },
        // typed, but not a price
        cellBad(row, g) {
            const d = this.draftOf(row, g)
            if (!d) return false
            const v = String(d.value).trim()
            const n = num(v)
            return !!v && (!Number.isFinite(n) || n <= 0 || n > MAX_PRICE)
        },
        isBusy(row, g) {
            return !!this.busy[this.key(row, g)]
        },
        isDone(row, g) {
            return !!this.done[this.key(row, g)]
        },
        // the cell shows a tick / cross / spinner (they sit where the count is)
        acting(row, g) {
            const k = this.key(row, g)
            return !!(this.drafts[k] || this.busy[k] || this.done[k])
        },
        // "cost $250" (the average), or "cost up to $280" in red when the
        // price is below what some units cost — the figure to price above.
        cellCost(row, g) {
            const c = this.cellOf(row, g)
            if (!c || !c.cost) return ''
            if (this.cellLow(row, g)) return this.$tp('cost up to {c}', { c: this.money(c.cost.max) })
            // the average to the dollar; the exact range is in the tooltip
            return this.$tp('cost') + ' ' + this.money(Math.round(c.cost.avg))
        },
        cellTitle(row, g) {
            const c = this.cellOf(row, g)
            if (!c) return ''
            const parts = []
            const d = this.draftOf(row, g)
            if (c.qty) {
                const loc = []
                if (c.iMobile) loc.push('iMobile ' + c.iMobile)
                if (c.exyon) loc.push('Exyon ' + c.exyon)
                parts.push(this.$tp('{n} in stock', { n: c.qty }) + (loc.length ? ' (' + loc.join(', ') + ')' : ''))
                if (c.cost) parts.push(this.$tp('cost') + ' ' + (c.cost.min === c.cost.max ? this.money(c.cost.min) : this.money(c.cost.min) + '–' + this.money(c.cost.max)))
                if (c.noCost) parts.push(this.$tp('{n} without cost', { n: c.noCost }))
                if (this.cellPrice(row, g) == null) parts.push(this.$tp('No price'))
                else if (!d && c.belowCost) parts.push(this.$tp('{n} below cost', { n: c.belowCost }))
                else if (d && this.cellLow(row, g)) parts.push(this.$tp('Below cost (up to {c})', { c: this.money(c.cost.max) }))
            }
            if (c.price == null && c.inherited) parts.push(this.$tp('Price from the all-grades price'))
            if (c.updatedBy) parts.push((/^claude-import \(CrazyParts/i.test(c.updatedBy) ? this.$tp('PDF price list') : c.updatedBy) + ' · ' + this.fmt(c.updatedAt))
            return parts.join('\n')
        },
        wildLabel(a) {
            if (!a.storage && !a.grade) return this.$tp('All grades')
            if (!a.grade) return a.storage + ' ' + this.$tp('all grades')
            return this.$tp('All storage') + ' ' + a.grade
        },
        // The box after this one (to the right, then the next row)
        nextInput(el) {
            const all = [...this.$refs.table.$el.querySelectorAll('input.pg-in')]
            const next = all[all.indexOf(el) + 1]
            if (next) next.focus()
        },
        // Up / down arrow: the same grade on the row above / below
        moveInput(e, step) {
            const g = e.target.getAttribute('data-g')
            const col = [...this.$refs.table.$el.querySelectorAll('input.pg-in[data-g="' + g + '"]')]
            const next = col[col.indexOf(e.target) + step]
            if (next) next.focus()
        },
        // Enter: save what was typed in this box, then the next box. A price
        // that can't be saved keeps the cursor here.
        async onEnter(row, g, e) {
            const el = e.target
            if (this.draftOf(row, g) && !this.isBusy(row, g) && !(await this.commit(row, g))) return
            this.nextInput(el)
        },
        // The cross / Esc: back to the saved price
        cancel(row, g) {
            const k = this.key(row, g)
            if (!this.busy[k]) this.$delete(this.drafts, k)
        },
        // The tick / Enter: save this one box. → false when nothing was sent
        // (not a price, or the removal was not confirmed).
        async commit(row, g) {
            const k = this.key(row, g)
            const d = this.drafts[k]
            if (!d || this.busy[k]) return false
            if (this.cellBad(row, g)) {
                this.$message.warning(this.$tp('Not a valid price'))
                return false
            }
            const v = String(d.value).trim()
            const job = { rows: [], remove: [] }
            if (v) {
                job.rows.push({ model: d.model, storage: d.storage, grade: d.grade, price: Math.round(num(v) * 100) / 100, currency: 'AUD' })
            } else {
                // a cleared box removes its price — asked first, it is easy to do by accident
                const item = [d.model, d.storage, d.grade === 'A+' ? 'A+ 100% Battery' : d.grade].filter(Boolean).join(' ')
                try {
                    await this.$confirm(this.$tp('Remove the price for {item}? Those units show Contact us unless an all-grades price covers them.', { item }), this.$tp('Remove price'), { type: 'warning' })
                } catch (e) {
                    return false
                }
                if (this.drafts[k] !== d || this.busy[k]) return false
                job.remove.push(d.priceId)
            }
            this.$set(this.busy, k, true)
            this.$set(this.stick, row.m.key, true)
            this.waiting += 1
            this.enqueue(() => this.saveCell(k, job))
            return true
        },
        // One box's save, in its turn. The page is refreshed after the last
        // save waiting (the tiles and the below-cost counts come from the
        // server); until then the box shows what was typed, locked.
        async saveCell(k, job) {
            let saved = false
            try {
                const r = await saveRefurbPrices(job.rows, job.remove)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                saved = true
            } catch (e) {
                // not saved: the typed price stays in its box, with the tick and the cross
                this.$message.error(this.msg(e, this.$tp('Failed to save the price')))
                this.$delete(this.busy, k)
            }
            this.waiting -= 1
            if (saved) this.unsynced.push(k)
            if (this.waiting > 0 || !this.unsynced.length) return
            const keys = this.unsynced.splice(0)
            const ok = await this.fetch(false)
            for (const key of keys) {
                this.$delete(this.busy, key)
                // saved but the page could not refresh: what was typed stays shown
                if (!ok) continue
                this.$delete(this.drafts, key)
                this.$set(this.done, key, true)
                setTimeout(() => this.$delete(this.done, key), 1600)
            }
        },
        fmt(d) {
            if (!d) return ''
            return new Date(d).toLocaleString('en-AU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
        },
        money(n) {
            return '$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
        },
        msg(e, fallback) {
            return (e && e.response && e.response.data && e.response.data.message) || (e && e.message) || fallback
        }
    }
}
</script>

<style lang="scss" scoped>
.pg { padding-top: 12px; padding-bottom: 12px; }

/* Tiles (figures + filters) */
.pg-top { display: flex; gap: 10px; align-items: stretch; flex-wrap: wrap; margin-bottom: 10px; }
.pg-tile {
    display: flex; align-items: center; gap: 10px; cursor: pointer; user-select: none;
    border: 1px solid #e4e7ed; border-radius: 6px; padding: 7px 14px; background: #fff;
    transition: border-color .15s, background .15s;
}
.pg-tile:hover { border-color: #c0c4cc; }
.pg-tile-n { font-size: 22px; font-weight: 600; color: #303133; line-height: 1.2; }
.pg-tile-l { font-size: 13px; color: #303133; line-height: 1.3; }
.pg-tile-s { font-size: 11px; color: #909399; line-height: 1.3; }
.pg-tile-missing .pg-tile-n { color: #e6a23c; }
.pg-tile-below .pg-tile-n { color: #f56c6c; }
.pg-tile.is-active { border-color: #409eff; background: #ecf5ff; box-shadow: 0 0 0 1px #409eff inset; }
.pg-tile-missing.is-active { border-color: #e6a23c; background: #fdf6ec; box-shadow: 0 0 0 1px #e6a23c inset; }
.pg-tile-below.is-active { border-color: #f56c6c; background: #fef0f0; box-shadow: 0 0 0 1px #f56c6c inset; }
.pg-facts { display: flex; flex-direction: column; justify-content: center; font-size: 12px; color: #909399; line-height: 1.45; padding-left: 6px; }
.pg-facts b { color: #606266; font-weight: 600; }
.pg-facts b.pg-ok { color: #67c23a; }
.pg-top-side { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.pg-top-side .el-button { margin-left: 0; }
/* a narrow window: the time moves into the Refresh button's tooltip */
@media (max-width: 1500px) { .pg-asof { display: none; } }
.pg-alert { margin-bottom: 10px; }

/* Search and categories */
.pg-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
.pg-search { width: 200px; }
.pg-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.pg-chip {
    font-size: 12px; color: #606266; border: 1px solid #dcdfe6; border-radius: 14px; padding: 3px 10px; cursor: pointer;
    background: #fff; line-height: 1.5; user-select: none; white-space: nowrap;
}
.pg-chip i { font-style: normal; color: #a8abb2; margin-left: 5px; }
.pg-chip:hover { border-color: #409eff; color: #409eff; }
.pg-chip.is-active { background: #409eff; border-color: #409eff; color: #fff; }
.pg-chip.is-active i { color: #d9ecff; }
.pg-muted { color: #909399; font-size: 12px; }
.pg-grey { color: #c0c4cc !important; }

/* Table */
.pg-table ::v-deep td { padding: 3px 0; }
.pg-table ::v-deep th { padding: 5px 0; }
.pg-table ::v-deep .pg-model-col { vertical-align: top; background: #fafafa; }
.pg-table ::v-deep td.pg-model-col { padding-top: 7px; }
.pg-table ::v-deep .pg-row-last > td { border-bottom: 2px solid #dcdfe6 !important; }
/* the model cell spans rows: keep it out of the row hover */
.pg-table ::v-deep .el-table__body tr:hover > td.pg-model-col { background: #fafafa; }
.pg-gh { color: #303133; }
.pg-gh-sub { display: block; font-size: 11px; font-weight: 400; color: #a8abb2; line-height: 1.3; }
.pg-model { display: flex; align-items: baseline; gap: 8px; line-height: 1.35; }
.pg-model-name { flex: 1; font-weight: 600; font-size: 13px; color: #303133; word-break: normal; }
.pg-model-qty { flex: none; font-size: 11px; color: #909399; white-space: nowrap; }
.pg-model-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }

/* A cell: the price box, then the stock and its cost on the same line */
.pg-cell { display: flex; align-items: center; flex-wrap: wrap; column-gap: 8px; min-height: 28px; }
.pg-in {
    flex: none; width: 78px; height: 26px; box-sizing: border-box; border: 1px solid #dcdfe6; border-radius: 4px;
    padding: 0 7px; text-align: right; font-size: 13px; font-weight: 600; color: #303133; outline: none; background: #fff;
    transition: border-color .12s, background .12s;
}
.pg-in::placeholder { color: #a8abb2; font-style: italic; font-weight: 400; }
/* nothing in stock: quiet until the row is hovered or the box is used */
.pg-nostock .pg-in { border-color: transparent; background: transparent; font-weight: 400; color: #909399; }
.pg-table ::v-deep .el-table__row:hover .pg-nostock .pg-in { border-color: #dcdfe6; background: #fff; }
.pg-missing .pg-in { border-color: #e6a23c; background: #fdf6ec; }
.pg-missing .pg-in::placeholder { color: #e6a23c; font-style: normal; font-size: 12px; }
.pg-low .pg-in { border-color: #f56c6c; background: #fef0f0; color: #f56c6c; }
.pg-changed .pg-in { border-color: #67c23a !important; background: #f0f9eb !important; color: #303133; font-weight: 600; }
.pg-changed.pg-low .pg-in { color: #f56c6c; }
.pg-removed .pg-in { border-color: #909399 !important; background: #f4f4f5 !important; }
.pg-bad .pg-in { border-color: #f56c6c !important; background: #fef0f0 !important; color: #f56c6c; }
.pg-in:focus { border-color: #409eff !important; background: #fff !important; }
.pg-ro { flex: none; width: 78px; text-align: right; font-size: 13px; font-weight: 600; color: #303133; }
.pg-nostock .pg-ro { font-weight: 400; color: #909399; }
.pg-inherited .pg-ro { color: #a8abb2; font-style: italic; font-weight: 400; }
.pg-missing .pg-ro { color: #e6a23c; font-weight: 400; font-size: 12px; }
/* A typed box: tick = save it, cross = put the saved price back. The same
   plain icons as the On order box on Stock Monitoring (user 2026-12-29). */
.pg-act { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 26px; margin-left: -2px; }
.pg-act i { font-size: 13px; padding: 2px; border-radius: 3px; user-select: none; }
.pg-yes, .pg-no { cursor: pointer; }
.pg-yes { color: #67c23a; }
.pg-no { color: #909399; }
.pg-yes:hover, .pg-no:hover { background: #f2f6fc; }
.pg-yes.is-off { color: #c0c4cc; cursor: not-allowed; background: none; }
.pg-act .el-icon-loading { color: #409eff; }
.pg-saved i { color: #67c23a; }
.pg-in[readonly] { cursor: default; }
.pg-info { font-size: 12px; white-space: nowrap; line-height: 1.3; }
.pg-pcs { color: #303133; }
.pg-cost { color: #909399; }
.pg-low .pg-cost { color: #f56c6c; }
</style>
