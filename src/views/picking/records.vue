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
                    <b>{{ s.row.orderNumber }}</b>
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
                    <span v-if="detail.status === 'discarded'"><b>{{ $tp('Discarded') }}:</b> {{ fmt(detail.discardedAt, true) }}<template v-if="detail.discardNote"> — {{ detail.discardNote }}</template></span>
                    <el-button v-if="detail.status === 'picking' && canRelease" size="mini" icon="el-icon-unlock" :loading="releasing === detail._id" @click="release(detail)">{{ $tp('Release') }}</el-button>
                    <span><b>{{ $tp('Time taken') }}:</b> {{ duration(took(detail)) }}</span>
                    <span><b>{{ $tp('Ordered') }}:</b> {{ detail.totals.ordered }}</span>
                    <span><b>{{ $tp('Picked') }}:</b> {{ detail.totals.picked }}</span>
                </div>
                <el-table :data="detail.lines" size="mini" border :max-height="520">
                    <el-table-column :label="$tp('Bin')" prop="location" width="110" />
                    <el-table-column label="SKU" prop="sku" width="140" />
                    <el-table-column :label="$tp('Item')" prop="name" min-width="220" show-overflow-tooltip />
                    <el-table-column :label="$tp('Ordered')" prop="ordered" width="75" align="right" />
                    <el-table-column :label="$tp('Picked')" prop="picked" width="70" align="right" />
                    <el-table-column :label="$tp('Short')" width="150">
                        <template slot-scope="s">
                            <span v-if="s.row.short" class="pr-short">{{ s.row.short }}<template v-if="s.row.reason"> · {{ $tp(s.row.reason) }}</template></span>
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
                <div class="pr-muted">{{ $tp('Record only — nothing was changed in Zoho or InFlow') }}</div>
            </template>
        </el-dialog>
    </div>
</template>

<script>
import { listPickRecords, getPickRecord, releasePick } from '@/api/picking'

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
            releasing: ''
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
        // picking / discarded / submitted (records before 2026-12-16 have no
        // status: submitted); an unfinished pick over 12 h old is stale
        statusOf(r) {
            if (r.status === 'picking' && r.heldAt) return { label: this.$tp('On hold'), type: 'warning' }
            if (r.status === 'picking') {
                const old = Date.now() - new Date(r.startedAt).getTime() > 12 * 3600 * 1000
                return old ? { label: this.$tp('Not submitted'), type: 'info' } : { label: this.$tp('Picking now'), type: '' }
            }
            if (r.status === 'discarded') return { label: this.$tp('Discarded'), type: 'info' }
            if (r.complete) return { label: this.$tp('Complete'), type: 'success' }
            return { label: this.$tp('{n} short', { n: r.totals.short }), type: 'warning' }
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
            this.$confirm(this.$tp('Release {no}? {by} is picking it — their pick will be discarded and anyone can pick the order', { no: row.orderNumber, by: row.picker }),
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
.pr-tap { color: #909399; }
.pr-muted { margin-top: 8px; font-size: 12px; color: #909399; }
.pr-release { margin-left: 6px; padding: 0; }
</style>
