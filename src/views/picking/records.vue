<template>
    <!-- Pick Records (2026-11-16): every pick from the PDA picking page — who
         picked which order, when it was started (the order opened) and
         submitted, how long it took, ordered vs picked and what was short.
         Since 2026-12-16 a pick shows up from the moment it starts. -->
    <div class="app-container pr">
        <div class="pr-bar">
            <!-- period (2026-12-17): the last 30 / 90 / 180 days or all, not a date picker -->
            <el-radio-group v-model="days" size="small" @change="load(1)">
                <el-radio-button v-for="p in periods" :key="p.days" :label="p.days">{{ p.label }}</el-radio-button>
            </el-radio-group>
            <el-select v-model="picker" size="small" clearable filterable :placeholder="$tp('Picker')" class="pr-sel" @change="load(1)">
                <el-option v-for="p in pickers" :key="p" :label="p" :value="p" />
            </el-select>
            <el-select v-model="source" size="small" clearable :placeholder="$tp('Source')" class="pr-sel" @change="load(1)">
                <el-option label="Zoho" value="zoho" />
                <el-option label="InFlow" value="inflow" />
            </el-select>
            <el-select v-model="status" size="small" clearable :placeholder="$tp('Status')" class="pr-sel" @change="load(1)">
                <el-option :label="$tp('Picking now')" value="picking" />
                <el-option :label="$tp('On hold')" value="held" />
                <el-option :label="$tp('Complete')" value="complete" />
                <el-option :label="$tp('Short')" value="short" />
                <el-option :label="$tp('Discarded')" value="discarded" />
            </el-select>
            <el-input v-model="search" size="small" clearable prefix-icon="el-icon-search" :placeholder="$tp('Order, customer or SKU')"
                class="pr-search" @keyup.enter.native="load(1)" @clear="load(1)" />
            <el-button size="small" icon="el-icon-refresh" :loading="loading" @click="load()">{{ $tp('Refresh') }}</el-button>
            <el-button v-if="canPick" size="small" type="primary" icon="el-icon-mobile" @click="openPda">{{ $tp('Open picking page') }}</el-button>
        </div>

        <el-table v-loading="loading" :data="records" size="small" border @row-click="open">
            <el-table-column :label="$tp('Started')" width="135">
                <template slot-scope="s">{{ fmt(s.row.startedAt) }}</template>
            </el-table-column>
            <el-table-column :label="$tp('Submitted')" width="135">
                <template slot-scope="s">{{ fmt(s.row.submittedAt) }}</template>
            </el-table-column>
            <el-table-column :label="$tp('Order')" min-width="170">
                <template slot-scope="s">
                    <!-- a Zoho order opens its sales order in Zoho Inventory — or its
                         invoice, for an invoice picked as itself ("inv-<id>", 2026-12-22) -->
                    <a v-if="s.row.source === 'zoho' && s.row.orderId" :href="zohoOrderUrl(s.row.orderId)" target="_blank" rel="noopener" class="pr-link" @click.stop><b>{{ s.row.orderNumber }}</b></a>
                    <b v-else>{{ s.row.orderNumber }}</b>
                    <el-tag size="mini" :type="s.row.source === 'zoho' ? '' : 'info'" class="pr-src">{{ s.row.source === 'zoho' ? 'Zoho' : 'InFlow' }}</el-tag>
                </template>
            </el-table-column>
            <el-table-column :label="$tp('Customer')" prop="customer" min-width="170" show-overflow-tooltip />
            <el-table-column :label="$tp('Picker')" prop="picker" width="130" />
            <el-table-column :label="$tp('Time taken')" width="100" align="right">
                <template slot-scope="s">{{ duration(took(s.row)) }}</template>
            </el-table-column>
            <el-table-column :label="$tp('Ordered')" width="80" align="right">
                <template slot-scope="s">{{ s.row.totals.ordered }}</template>
            </el-table-column>
            <el-table-column :label="$tp('Picked')" width="80" align="right">
                <template slot-scope="s">{{ s.row.totals.picked }}</template>
            </el-table-column>
            <el-table-column :label="$tp('Status')" width="190">
                <template slot-scope="s">
                    <el-tag size="mini" :type="statusOf(s.row).type" :title="s.row.discardNote || ''">{{ statusOf(s.row).label }}</el-tag>
                    <!-- one record per order (2026-12-24): picked again on this record -->
                    <el-tag v-if="submitCount(s.row) > 1" size="mini" effect="plain" class="pr-zoho">{{ $tp('Picked {n} times', { n: submitCount(s.row) }) }}</el-tag>
                    <!-- items scanned that are not on the order (2026-12-17) -->
                    <el-tag v-if="s.row.totals && s.row.totals.over" size="mini" type="warning" effect="plain" class="pr-zoho">{{ $tp('{n} more than ordered', { n: s.row.totals.over }) }}</el-tag>
                    <el-tag v-if="s.row.totals && s.row.totals.extra" size="mini" type="warning" effect="plain" class="pr-zoho">{{ $tp('{n} not on order', { n: s.row.totals.extra }) }}</el-tag>
                    <!-- InFlow: the Zoho stock deduction (2026-12-17) -->
                    <el-tag v-if="zohoOf(s.row)" size="mini" effect="plain" :type="zohoOf(s.row).type" :title="zohoOf(s.row).title" class="pr-zoho">{{ zohoOf(s.row).label }}</el-tag>
                    <!-- its dispatch record was not updated (2026-12-30): retried in the detail -->
                    <el-tag v-if="dispatchFailed(s.row)" size="mini" type="danger" effect="plain" class="pr-zoho">{{ $tp('Dispatch not updated') }}</el-tag>
                    <!-- an open pick locks its order: a supervisor can free it -->
                    <el-button v-if="s.row.status === 'picking' && canRelease" size="mini" type="text" icon="el-icon-unlock" class="pr-release"
                        :loading="releasing === s.row._id" @click.stop="release(s.row)">{{ $tp('Release') }}</el-button>
                </template>
            </el-table-column>
        </el-table>
        <pagination v-show="total > 0" :total="total" :page.sync="page" :limit.sync="pageSize" @pagination="load()" />

        <el-dialog :title="detail ? detail.orderNumber : ''" :visible.sync="detailOpen" width="980px" append-to-body>
            <template v-if="detail">
                <div class="pr-meta">
                    <span><b>{{ $tp('Customer') }}:</b> {{ detail.customer }}</span>
                    <span><b>{{ $tp('Picker') }}:</b> {{ detail.picker }}</span>
                    <span><b>{{ $tp('Status') }}:</b> <el-tag size="mini" :type="statusOf(detail).type">{{ statusOf(detail).label }}</el-tag></span>
                    <span><b>{{ $tp('Started') }}:</b> {{ fmt(detail.startedAt, true) }}</span>
                    <span><b>{{ $tp('Submitted') }}:</b> {{ fmt(detail.submittedAt, true) }}</span>
                    <span v-if="detail.status === 'picking' && detail.progressAt"><b>{{ $tp('Last scan saved') }}:</b> {{ fmt(detail.progressAt, true) }}</span>
                    <span v-if="detail.status === 'picking' && detail.heldAt"><b>{{ $tp('On hold') }}:</b> {{ fmt(detail.heldAt, true) }}</span>
                    <span v-for="(h, i) in detail.handovers || []" :key="'h' + i"><b>{{ $tp('Handed over') }}:</b> {{ h.from }} → {{ h.to }}, {{ fmt(h.at, true) }}</span>
                    <span v-if="detail.status === 'picking' && detail.reopen"><b>{{ $tp('Picking again') }}:</b> {{ $tp('pick {n} · last submitted by {by} at {t}', { n: detail.reopen.n, by: detail.reopen.prevPicker, t: fmt(detail.reopen.prevSubmittedAt, true) }) }}</span>
                    <span v-if="detail.status === 'discarded'"><b>{{ $tp('Discarded') }}:</b> {{ fmt(detail.discardedAt, true) }}<template v-if="detail.discardNote"> — {{ detail.discardNote }}</template></span>
                    <el-button v-if="detail.status === 'picking' && canRelease" size="mini" icon="el-icon-unlock" :loading="releasing === detail._id" @click="release(detail)">{{ $tp('Release') }}</el-button>
                    <span><b>{{ $tp('Time taken') }}:</b> {{ duration(took(detail)) }}</span>
                    <span><b>{{ $tp('Ordered') }}:</b> {{ detail.totals.ordered }}</span>
                    <span><b>{{ $tp('Picked') }}:</b> {{ detail.totals.picked }}</span>
                    <span v-if="detail.totals.over" class="pr-short">{{ $tp('{n} more than ordered', { n: detail.totals.over }) }}</span>
                    <span v-if="detail.totals.extra" class="pr-short">{{ $tp('{n} not on order', { n: detail.totals.extra }) }}</span>
                </div>
                <el-table :data="detail.lines" size="mini" border :max-height="520" :row-class-name="lineClass">
                    <el-table-column :label="$tp('Bin')" prop="location" width="110" />
                    <el-table-column label="SKU" prop="sku" width="140" />
                    <el-table-column :label="$tp('Item')" prop="name" min-width="220" show-overflow-tooltip />
                    <el-table-column :label="$tp('Ordered')" prop="ordered" width="75" align="right" />
                    <el-table-column :label="$tp('Picked')" prop="picked" width="70" align="right" />
                    <el-table-column :label="$tp('Short')" width="150">
                        <template slot-scope="s">
                            <span v-if="s.row.extra" class="pr-short">{{ $tp('Not on this order') }}</span>
                            <span v-else-if="s.row.over" class="pr-short">{{ $tp('{n} more than ordered', { n: s.row.over }) }}</span>
                            <span v-else-if="s.row.short" class="pr-short">{{ s.row.short }}<template v-if="s.row.reason"> · {{ $tp(s.row.reason) }}</template></span>
                        </template>
                    </el-table-column>
                    <el-table-column :label="$tp('How')" width="130">
                        <template slot-scope="s">
                            <span v-if="s.row.scanned">{{ $tp('{n} scanned', { n: s.row.scanned }) }}</span>
                            <span v-if="s.row.scanned && s.row.tapped"> · </span>
                            <span v-if="s.row.tapped" class="pr-tap">{{ $tp('{n} tapped', { n: s.row.tapped }) }}</span>
                        </template>
                    </el-table-column>
                    <el-table-column :label="$tp('Scanned at')" width="150">
                        <template slot-scope="s">
                            <span v-if="s.row.scans && s.row.scans.length">{{ time(s.row.scans[0].at) }}<template v-if="s.row.scans.length > 1"> – {{ time(s.row.scans[s.row.scans.length - 1].at) }}</template></span>
                        </template>
                    </el-table-column>
                </el-table>
                <!-- every submit of this record (2026-12-24): who, when, what changed -->
                <div v-if="submitCount(detail) > 1 || (detail.repickDrops || []).length" class="pr-zbox">
                    <div class="pr-zhead"><b>{{ $tp('Picks of this order') }}</b></div>
                    <div v-for="p in detail.submits || []" :key="'p' + p.n" class="pr-sub">
                        <b>#{{ p.n }}</b> {{ fmt(p.at, true) }} · {{ p.by }} · {{ duration(p.durationSec) }}
                        <template v-if="p.totals"> · {{ $tp('{p} of {t} picked', { p: p.totals.picked, t: p.totals.ordered }) }}</template>
                        <span v-for="(x, i) in p.changes || []" :key="i" class="pr-zitem pr-tap">{{ x.sku || x.name }} {{ x.from }} → {{ x.to }}<template v-if="x.orderedTo != null"> ({{ $tp('ordered {a} → {b}', { a: x.orderedFrom, b: x.orderedTo }) }})</template></span>
                        <span v-if="p.n > 1 && !(p.changes || []).length" class="pr-tap">{{ $tp('nothing changed') }}</span>
                    </div>
                    <div v-for="(x, i) in detail.repickDrops || []" :key="'x' + i" class="pr-sub pr-tap">
                        {{ $tp('Picked again by {by} at {t}, not submitted', { by: x.picker, t: fmt(x.at, true) }) }} — {{ x.note }}
                    </div>
                </div>
                <!-- an order made in the dashboard: the pick is a batch of its
                     dispatch record in Order Dispatch (2026-12-30) -->
                <div v-if="detail.dispatchId && detail.status === 'submitted'" class="pr-zbox">
                    <div class="pr-zhead">
                        <b>{{ $tp('Order Dispatch record') }}:</b>
                        <el-tag v-if="dispatchOf(detail)" size="mini" :type="dispatchOf(detail).type">{{ dispatchOf(detail).label }}</el-tag>
                        <a v-if="canSeeDispatch" class="pr-link pr-go" @click="openDispatch(detail)">{{ $tp('Open in Order Dispatch') }}</a>
                        <el-button v-if="canAdjust && dispatchFailed(detail)" size="mini" type="primary" plain icon="el-icon-refresh" :loading="syncing === detail._id" @click="retryDispatch(detail)">
                            {{ $tp('Update Order Dispatch') }}
                        </el-button>
                    </div>
                    <div v-if="dispatchFailed(detail) && detail.dispatchSync" class="pr-zerr">{{ detail.dispatchSync.error }}</div>
                </div>
                <!-- InFlow picks deduct the picked stock in Zoho (2026-12-17) -->
                <div v-if="detail.source === 'inflow' && detail.status === 'submitted'" class="pr-zbox">
                    <div class="pr-zhead">
                        <b>{{ $tp('Zoho stock') }}:</b>
                        <el-tag v-if="zohoOf(detail)" size="mini" :type="zohoOf(detail).type">{{ zohoOf(detail).label }}</el-tag>
                        <span v-else class="pr-tap">{{ $tp('Not deducted (picked before 17 Dec)') }}</span>
                        <span v-if="detail.zohoAdjustment && detail.zohoAdjustment.id" class="pr-tap">
                            {{ $tp('Adjustment') }}
                            <a :href="zohoUrl('inventory/adjustments', detail.zohoAdjustment.id)" target="_blank" rel="noopener" class="pr-link">{{ detail.zohoAdjustment.number || detail.zohoAdjustment.id }}</a>
                            · {{ $tp('reason') }} Inflow Sales Order · {{ fmt(detail.zohoAdjustment.at, true) }}
                        </span>
                        <el-button v-if="canAdjust && canRetry(detail)" size="mini" type="primary" plain icon="el-icon-refresh" :loading="adjusting === detail._id" @click="retryAdjust(detail)">
                            {{ $tp('Deduct in Zoho') }}
                        </el-button>
                    </div>
                    <div v-if="detail.zohoAdjustment && detail.zohoAdjustment.error" class="pr-zerr">{{ detail.zohoAdjustment.error }}</div>
                    <div v-if="detail.zohoAdjustment && (detail.zohoAdjustment.returned || []).length" class="pr-zlines">
                        {{ $tp('Added back') }}:
                        <span v-for="(l, i) in detail.zohoAdjustment.returned" :key="'r' + i" class="pr-zitem">{{ l.sku || l.name }} +{{ l.qty }}</span>
                    </div>
                    <div v-if="detail.zohoAdjustment && (detail.zohoAdjustment.skipped || []).length" class="pr-zlines">
                        {{ $tp('Not deducted') }}:
                        <span v-for="(l, i) in detail.zohoAdjustment.skipped" :key="'s' + i" class="pr-zitem pr-tap">{{ l.sku || l.name }} ×{{ l.qty }} — {{ $tp(l.why) }}</span>
                    </div>
                    <!-- the earlier submits' adjustments (2026-12-24) -->
                    <div v-for="(a, i) in detail.zohoAdjustments || []" :key="'a' + i" class="pr-zlines pr-tap">
                        {{ $tp('Earlier') }}:
                        <a v-if="a.id" :href="zohoUrl('inventory/adjustments', a.id)" target="_blank" rel="noopener" class="pr-link">{{ a.number || a.id }}</a>
                        <span v-else>{{ a.status }}</span>
                        · {{ fmt(a.at, true) }}
                        <template v-if="a.status === 'done'"> · {{ $tp('deducted {n}', { n: unitsOf(a.lines) }) }}<template v-if="unitsOf(a.returned)">, {{ $tp('added back {n}', { n: unitsOf(a.returned) }) }}</template></template>
                    </div>
                </div>
                <div v-else class="pr-muted">{{ $tp('Record only — nothing was changed in Zoho or InFlow') }}</div>
            </template>
        </el-dialog>
    </div>
</template>

<script>
import { listPickRecords, getPickRecord, releasePick, retryPickAdjustment, retryPickDispatchSync } from '@/api/picking'

// the first day of the last n days (today counts as one), Melbourne time like
// the records' own `day` (YYYY-MM-DD)
const since = n => {
    const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date()) + 'T00:00:00Z')
    d.setUTCDate(d.getUTCDate() - (n - 1))
    return d.toISOString().slice(0, 10)
}

export default {
    name: 'PickRecords',
    data() {
        return {
            days: 30, // 0 = all
            picker: '',
            source: '',
            status: '',
            search: '',
            records: [],
            pickers: [],
            total: 0,
            page: 1,
            pageSize: 25,
            loading: false,
            detail: null,
            detailOpen: false,
            releasing: '',
            adjusting: '',
            syncing: ''
        }
    },
    computed: {
        periods() {
            return [30, 90, 180].map(n => ({ days: n, label: this.$tp('{n} Days', { n }) })).concat({ days: 0, label: this.$tp('All') })
        },
        canPick() {
            return this.$auth.hasPermi('pick:order:pick')
        },
        canRelease() {
            return this.$auth.hasPermi('pick:record:release')
        },
        zohoUrl() {
            return (path, id) => `https://inventory.zoho.com/app/746138234#/${path}/${id}`
        },
        zohoOrderUrl() {
            return id => /^inv-/.test(id) ? this.zohoUrl('invoices', id.slice(4)) : this.zohoUrl('salesorders', id)
        },
        canAdjust() {
            return this.$auth.hasPermi('pick:record:adjust')
        },
        // the link to Order Dispatch only for those who can open that page
        canSeeDispatch() {
            return this.$auth.hasPermi('inflow:order:view')
        }
    },
    created() {
        this.load()
    },
    methods: {
        fmt(d, seconds) {
            if (!d) return '—'
            const o = { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }
            if (seconds === true) o.second = '2-digit'
            return new Date(d).toLocaleString('en-AU', o)
        },
        time(d) {
            return d ? new Date(d).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : ''
        },
        // short, more than ordered, or not on the order: the pick page's orange
        lineClass({ row }) {
            return row.extra || row.short || row.over ? 'pr-line-warn' : ''
        },
        // picking / discarded / submitted (records before 2026-12-16 have no
        // status: submitted); an unfinished pick over 12 h old is stale
        statusOf(r) {
            if (r.status === 'picking' && r.heldAt) return { label: this.$tp('On hold'), type: 'warning' }
            if (r.status === 'picking' && r.reopen) return { label: this.$tp('Picking again'), type: '' }
            if (r.status === 'picking') {
                const old = Date.now() - new Date(r.startedAt).getTime() > 12 * 3600 * 1000
                return old ? { label: this.$tp('Not submitted'), type: 'info' } : { label: this.$tp('Picking now'), type: '' }
            }
            if (r.status === 'discarded') return { label: this.$tp('Discarded'), type: 'info' }
            if (r.complete) return { label: this.$tp('Complete'), type: 'success' }
            return { label: this.$tp('{n} short', { n: r.totals.short }), type: 'warning' }
        },
        // a submitted InFlow pick's Zoho stock deduction, as a tag
        zohoOf(r) {
            const a = r && r.source === 'inflow' && r.status === 'submitted' && r.zohoAdjustment
            if (!a) return null
            const unlinked = (a.skipped || []).filter(s => !['Already deducted by an earlier pick', 'Not on the order', 'More than ordered'].includes(s.why)).length
            if (a.status === 'done') {
                const back = (a.returned || []).length
                const label = back && !(a.lines || []).length ? this.$tp('Zoho added back') : back ? this.$tp('Zoho deducted + added back') : this.$tp('Zoho deducted')
                return { type: unlinked ? 'warning' : 'success', label, title: unlinked ? this.$tp('{n} lines not in Zoho', { n: unlinked }) : '' }
            }
            if (a.status === 'skipped') return { type: 'info', label: this.$tp('Zoho: nothing to deduct'), title: unlinked ? this.$tp('{n} lines not in Zoho', { n: unlinked }) : '' }
            if (a.status === 'failed') return { type: 'danger', label: this.$tp('Zoho failed'), title: a.error || '' }
            return { type: 'warning', label: this.$tp('Zoho pending'), title: '' }
        },
        // a pick of an order with a dispatch record (2026-12-30): what its
        // last submit did there
        dispatchOf(r) {
            const s = r && r.dispatchSync
            if (!s) return { type: 'warning', label: this.$tp('Not updated') }
            if (s.status === 'failed') return { type: 'danger', label: this.$tp('Not updated') }
            if (s.batchNo) return { type: 'success', label: this.$tp('Batch #{n}', { n: s.batchNo }) }
            return { type: 'info', label: this.$tp('Order Dispatch updated') }
        },
        dispatchFailed(r) {
            return !!r && !!r.dispatchId && r.status === 'submitted' && (!r.dispatchSync || r.dispatchSync.status === 'failed')
        },
        openDispatch(r) {
            this.detail = null
            this.$router.push({ path: '/inflow/orderDispatch', query: { search: r.orderNumber } })
        },
        async retryDispatch(row) {
            this.syncing = row._id
            try {
                const r = await retryPickDispatchSync(row._id)
                this.detail = r.record
                const s = r.record.dispatchSync || {}
                if (s.status === 'done') this.$message.success(this.$tp('Order Dispatch updated for {no}', { no: row.orderNumber }))
                else this.$message.error(s.error || this.$tp('Not updated'))
                this.load()
            } catch (e) {
                // a refused request is already reported by the request layer
            } finally {
                this.syncing = ''
            }
        },
        // times the record was submitted (records from before 2026-12-24: once)
        submitCount(r) {
            return r && r.status !== 'discarded' ? Math.max(r.status === 'picking' && !r.reopen ? 0 : 1, (r.submits || []).length) : 0
        },
        unitsOf(lines) {
            return (lines || []).reduce((n, l) => n + (Number(l.qty) || 0), 0)
        },
        // failed, or pending for over 10 minutes (the server checks too)
        canRetry(r) {
            const a = r.zohoAdjustment
            if (!a) return false
            return a.status === 'failed' || (a.status === 'pending' && Date.now() - new Date(a.at).getTime() > 10 * 60 * 1000)
        },
        retryAdjust(row) {
            this.$confirm(this.$tp('Deduct the picked stock of {no} in Zoho now?', { no: row.orderNumber }), this.$tp('Deduct in Zoho'), { type: 'warning' })
                .then(async() => {
                    this.adjusting = row._id
                    try {
                        const r = await retryPickAdjustment(row._id)
                        this.detail = r.record
                        const a = r.record.zohoAdjustment || {}
                        if (a.status === 'done') this.$message.success(this.$tp('Zoho stock deducted for {no}', { no: row.orderNumber }))
                        else this.$message.error(a.error || this.$tp('Zoho stock not deducted'))
                        this.load()
                    } finally {
                        this.adjusting = ''
                    }
                }).catch(() => {})
        },
        // seconds: submitted = start → submit; picking = start → its last saved
        // scan; time on hold left out (2026-12-17)
        took(r) {
            if (r.durationSec != null) return r.durationSec
            const end = r.status === 'discarded' ? r.discardedAt : r.progressAt
            if (!r.startedAt || !end) return null
            return Math.max(0, Math.round((new Date(end) - new Date(r.startedAt) - (Number(r.heldMs) || 0)) / 1000))
        },
        duration(s) {
            if (s == null) return '—'
            const m = Math.floor(s / 60)
            return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s % 60).padStart(2, '0')}`
        },
        async load(page) {
            if (page) this.page = page
            this.loading = true
            try {
                const r = await listPickRecords({
                    from: this.days ? since(this.days) : undefined,
                    picker: this.picker || undefined,
                    source: this.source || undefined,
                    status: this.status || undefined,
                    search: this.search.trim() || undefined,
                    page: this.page,
                    pageSize: this.pageSize
                })
                this.records = r.records || []
                this.total = r.total || 0
                this.pickers = r.pickers || []
            } finally {
                this.loading = false
            }
        },
        async open(row) {
            const r = await getPickRecord(row._id)
            this.detail = r.record
            this.detailOpen = true
        },
        // free an order locked by an open pick; that picker can't submit it any more
        release(row) {
            const text = row.reopen
                ? this.$tp('Release {no}? {by} is picking it again — the changes are dropped and it goes back to the pick submitted at {t}', { no: row.orderNumber, by: row.picker, t: this.fmt(row.reopen.prevSubmittedAt) })
                : this.$tp('Release {no}? {by} is picking it — their pick will be discarded and anyone can pick the order', { no: row.orderNumber, by: row.picker })
            this.$confirm(text,
                this.$tp('Release'), { type: 'warning' })
                .then(async() => {
                    this.releasing = row._id
                    try {
                        await releasePick(row._id)
                        this.$message.success(this.$tp('{no} released', { no: row.orderNumber }))
                        if (this.detail && this.detail._id === row._id) this.detailOpen = false
                        this.load()
                    } finally {
                        this.releasing = ''
                    }
                }).catch(() => {})
        },
        openPda() {
            window.open(this.$router.resolve({ path: '/pick' }).href, '_blank')
        }
    }
}
</script>

<style lang="scss" scoped>
.pr-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
.pr-bar .el-button + .el-button { margin-left: 0; }
.pr-sel { width: 130px; }
.pr-search { width: 220px; }
.pr-src { margin-left: 6px; }
.pr-meta { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-bottom: 10px; font-size: 13px; }
.pr-short { color: #b45309; font-weight: 600; }
::v-deep .el-table .pr-line-warn > td { background: #fff7ed; }
.pr-tap { color: #909399; }
.pr-muted { margin-top: 8px; font-size: 12px; color: #909399; }
.pr-release { margin-left: 6px; padding: 0; }
.pr-zoho { margin-left: 4px; }
.pr-zbox { margin-top: 10px; padding: 8px 10px; border: 1px solid #ebeef5; border-radius: 4px; font-size: 13px; line-height: 1.7; }
.pr-zhead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.pr-zerr { color: #f56c6c; }
.pr-zlines { color: #606266; }
.pr-zitem { display: inline-block; margin-right: 12px; }
.pr-sub { color: #606266; }
.pr-sub .pr-zitem { margin-left: 10px; margin-right: 0; }
.pr-link { color: #1890ff; }
.pr-go { cursor: pointer; }
.pr-link:hover { text-decoration: underline; }
</style>
