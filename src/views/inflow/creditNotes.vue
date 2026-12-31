<template>
    <!-- InFlow → Credit Notes (user ask 2026-12-30): the credit notes as their
         own module — the list, one credit note's detail (what it credits, where
         its credit went), and making one in the dashboard. A credit note is
         still a document of the orders' collection with a negative total, so
         Apply Credit (on an order), the statements and the customer balances
         work as before. Making / deleting one needs inflow:order:payment.
         One made here starts as Pending: it gives no credit until someone
         with inflow:credit:approve approves it. -->
    <div class="credit-notes app-container">
        <!-- Whose credit notes (2026-12-31, as on Sales Orders): one vendor
             at a time — the default vendor to start with — or all of them. -->
        <div class="cn-vhead">
            <el-dropdown trigger="click" placement="bottom-start" @command="pickVendor">
                <span class="cn-vhead-name" title="Switch company">{{ query.vendor || 'All companies' }}<i class="el-icon-arrow-down cn-vhead-arrow" /></span>
                <el-dropdown-menu slot="dropdown" class="io-vhead-menu">
                    <el-dropdown-item v-for="v in vendorChoices" :key="v" :command="v" :class="{ 'is-current': v === query.vendor }">{{ v }}</el-dropdown-item>
                    <el-dropdown-item command="" divided :class="{ 'is-current': !query.vendor }">All companies</el-dropdown-item>
                </el-dropdown-menu>
            </el-dropdown>
        </div>

        <div class="cn-filters">
            <el-input v-model="query.search" size="small" clearable class="f-search"
                placeholder="Search credit note #, reference, customer"
                @keyup.enter.native="reload" @clear="reload">
                <el-button slot="append" icon="el-icon-search" title="Search" @click="reload" />
            </el-input>
            <el-select v-model="query.customer" size="small" clearable filterable placeholder="Customer" class="f-sel-w" @change="reload">
                <el-option v-for="c in filters.customers" :key="c" :label="c" :value="c" />
            </el-select>
            <el-date-picker v-model="dateRange" size="small" type="daterange" value-format="yyyy-MM-dd"
                start-placeholder="From" end-placeholder="To" class="f-date" @change="onDateRange" />
            <el-button v-if="hasFilters" size="small" type="text" icon="el-icon-refresh-left" class="cn-reset" @click="resetFilters">Reset</el-button>
            <span class="cn-spacer" />
            <el-button v-if="canManage" size="small" type="primary" icon="el-icon-plus" @click="newVisible = true">New Credit Note</el-button>
        </div>

        <!-- the same tab bar as Sales Orders: waiting for approval / credit left / used up -->
        <div class="cn-bar">
            <div class="cn-tabs">
                <button v-for="t in stateTabs" :key="t.key" type="button" class="cn-tab"
                    :class="['cn-tab-' + t.key, { 'is-active': query.state === t.value, 'is-empty': t.count === 0 }]"
                    @click="setState(t.value)">{{ t.label }}<span v-if="t.count != null" class="cn-tab-n">{{ t.count.toLocaleString() }}</span></button>
            </div>
        </div>

        <el-table v-loading="loading" :data="rows" border size="mini" height="calc(100vh - 288px)" class="cn-table"
            empty-text="No credit notes match" @sort-change="onSort">
            <el-table-column prop="invoiceNumber" label="Credit note #" min-width="146" sortable="custom">
                <template slot-scope="s">
                    <div class="cn-no">
                        <el-link type="primary" :underline="false" @click="openDetail(s.row)">{{ noteNoText(s.row) }}</el-link>
                        <!-- made with items the customer had never ordered -->
                        <el-tooltip v-if="s.row.neverOrderedCount" placement="top"
                            :content="s.row.neverOrderedCount + (s.row.neverOrderedCount === 1 ? ' item was' : ' items were') + ' never ordered by this customer'">
                            <i class="el-icon-warning cn-never-ico" />
                        </el-tooltip>
                        <el-tooltip v-if="s.row.emailedAt" placement="top"
                            :content="'Emailed to ' + (s.row.emailedTo || 'the customer') + ' · ' + dateTime(s.row.emailedAt)">
                            <i class="el-icon-message cn-mailed" />
                        </el-tooltip>
                    </div>
                    <div v-if="s.row.vendor && !query.vendor" class="cn-vendor" :title="s.row.vendor">{{ s.row.vendor }}</div>
                </template>
            </el-table-column>
            <el-table-column prop="customerName" label="Customer" min-width="120" sortable="custom" show-overflow-tooltip>
                <template slot-scope="s">{{ s.row.customerName || '—' }}</template>
            </el-table-column>
            <el-table-column prop="invoiceDate" label="Date" width="94" sortable="custom">
                <template slot-scope="s">{{ dateStr(s.row) }}</template>
            </el-table-column>
            <el-table-column prop="lineItemCount" label="Items" width="58" align="right">
                <template slot-scope="s">{{ s.row.lineItemCount == null ? '—' : s.row.lineItemCount }}</template>
            </el-table-column>
            <el-table-column prop="creditAmount" label="Credit" width="108" align="right" sortable="custom">
                <template slot-scope="s">{{ money(s.row.creditAmount) }}</template>
            </el-table-column>
            <el-table-column prop="applied" label="Applied" width="104" align="right" sortable="custom">
                <template slot-scope="s"><span :class="{ 'cn-dim': !(s.row.applied > 0) }">{{ money(s.row.applied) }}</span></template>
            </el-table-column>
            <el-table-column prop="available" label="Available" width="108" align="right" sortable="custom">
                <template slot-scope="s"><span :class="s.row.available > 0 ? 'cn-avail' : 'cn-dim'">{{ money(s.row.available) }}</span></template>
            </el-table-column>
            <el-table-column label="Status" width="96" align="center">
                <template slot-scope="s"><el-tag size="mini" :type="stateTag(s.row.state)" :effect="stateEffect(s.row.state)">{{ stateLabel(s.row.state) }}</el-tag></template>
            </el-table-column>
            <!-- one more action (Approve) for who may approve: the other columns are kept narrow enough for it -->
            <el-table-column label="" :width="canApprove ? 186 : 130">
                <template slot-scope="s">
                    <div class="cn-actions">
                        <el-button size="mini" type="text" @click="openDetail(s.row)">View Detail</el-button>
                        <el-button size="mini" type="text" :loading="pdfBuilding && pdfFor === s.row._id" @click="showPdf(s.row)">PDF</el-button>
                        <el-button v-if="canApprove && s.row.state === 'pending'" size="mini" type="text" class="cn-approve"
                            :loading="approving === s.row._id" @click="approve(s.row)">Approve</el-button>
                    </div>
                </template>
            </el-table-column>
        </el-table>

        <div class="cn-pager">
            <el-pagination background layout="total, sizes, prev, pager, next, jumper"
                :total="total" :page-size="query.pageSize" :page-sizes="[25, 50, 100, 200]"
                :current-page="query.page" @current-change="onPage" @size-change="onSize" />
        </div>

        <!-- One credit note -->
        <el-dialog :visible.sync="detailVisible" width="900px" top="5vh">
            <template slot="title">
                <span class="el-dialog__title">{{ detail ? detail.invoiceNumber : 'Credit note' }}</span>
                <i v-if="detail && detail.numberLocked" class="el-icon-lock cn-no-fixed" title="Given by the system — it never changes." />
                <span v-if="detail && detail.customNumber" class="cn-ref-head" title="Reference">{{ detail.customNumber }}</span>
                <el-tag v-if="detail && detail.state" size="small" :type="stateTag(detail.state)" :effect="stateEffect(detail.state)" class="cn-head-tag">{{ stateLabel(detail.state) }}</el-tag>
            </template>
            <div v-loading="detailLoading" class="cn-detail">
                <template v-if="detail && detail.lineItems">
                    <div class="cn-figs">
                        <div class="cn-fig">
                            <div class="cn-fig-l">Credit</div>
                            <div class="cn-fig-v">{{ money(detail.creditAmount) }}</div>
                            <div class="cn-fig-s">{{ money(-detail.subtotal) }} + GST {{ money(-detail.tax) }}</div>
                        </div>
                        <div class="cn-fig">
                            <div class="cn-fig-l">Applied</div>
                            <div class="cn-fig-v" :class="{ 'cn-fig-none': !(detail.applied > 0) }">{{ money(detail.applied) }}</div>
                            <div class="cn-fig-s">{{ appliedNote }}</div>
                        </div>
                        <div class="cn-fig" :class="{ 'cn-fig-avail': detail.available > 0, 'cn-fig-pending': detail.state === 'pending' }">
                            <div class="cn-fig-l">Available</div>
                            <div class="cn-fig-v">{{ money(detail.available) }}</div>
                            <div class="cn-fig-s">{{ detail.state === 'pending' ? 'waiting for approval' : detail.available > 0 ? 'credit left to apply' : 'fully used' }}</div>
                        </div>
                    </div>

                    <el-descriptions :column="detailDiscounted || canChangeDiscount ? 5 : 4" size="small" direction="vertical" :colon="false" class="cn-desc">
                        <el-descriptions-item label="Customer">{{ detail.customerName || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Company">{{ detail.vendor || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Date">{{ dateStr(detail) }}</el-descriptions-item>
                        <el-descriptions-item label="Made">{{ detail.madeHere ? 'In the dashboard' + (detail.createdBy ? ' by ' + detail.createdBy : '') : 'In InFlow' }}</el-descriptions-item>
                        <!-- the discount rate: its customer's when it was made, changeable while unused -->
                        <el-descriptions-item v-if="detailDiscounted || canChangeDiscount" label="Discount">
                            <span v-if="detail.discountPercent" class="cn-disc-val">{{ detail.discountPercent }}%</span>
                            <span v-else-if="detailDiscounted" class="cn-disc-val">Per line</span>
                            <span v-else class="cn-count cn-disc-val">—</span>
                            <el-link v-if="canChangeDiscount" type="primary" :underline="false" class="cn-disc-link" :disabled="discSaving" @click="editDiscount">{{ detailDiscounted ? 'Change' : 'Set' }}</el-link>
                        </el-descriptions-item>
                        <el-descriptions-item v-if="detail.approvedAt" label="Approved" :span="5">{{ (detail.approvedBy ? 'By ' + detail.approvedBy + ' · ' : '') + dateTime(detail.approvedAt) }}</el-descriptions-item>
                        <el-descriptions-item v-if="detail.emailedAt" label="Emailed" :span="5">
                            <i class="el-icon-message cn-mailed" /> {{ detail.emailedTo || 'the customer' }} · {{ dateTime(detail.emailedAt) }}
                        </el-descriptions-item>
                    </el-descriptions>

                    <el-alert v-if="detail.neverOrderedCount" type="warning" :closable="false" show-icon class="cn-never-alert"
                        :title="detail.neverOrderedCount + (detail.neverOrderedCount === 1 ? ' item' : ' items') + ' on this credit note had never been ordered by ' + (detail.customerName || 'the customer') + ' when it was made.'" />

                    <div class="cn-sub">Items <span class="cn-count">({{ detail.lineItems.length }})</span></div>
                    <el-table :data="pagedLines" size="mini" border :row-class-name="lineClass">
                        <el-table-column label="SKU / Barcode" width="150">
                            <template slot-scope="s">
                                <div class="cn-li-code">{{ s.row.imbSku || s.row.sku || '—' }}</div>
                                <div v-if="s.row.imbSku && s.row.sku && s.row.sku !== s.row.imbSku" class="cn-li-sku">{{ s.row.sku }}</div>
                            </template>
                        </el-table-column>
                        <el-table-column label="Item" min-width="260">
                            <template slot-scope="s">
                                <div class="cn-li-desc">{{ s.row.description || '—' }}
                                    <el-tag v-if="s.row.neverOrdered" size="mini" type="danger" effect="dark" class="cn-never-tag"><i class="el-icon-warning" /> Never Ordered</el-tag>
                                </div>
                            </template>
                        </el-table-column>
                        <el-table-column label="Qty" width="80" align="right"><template slot-scope="s">{{ s.row.quantity }}</template></el-table-column>
                        <el-table-column label="Unit price" width="110" align="right"><template slot-scope="s">{{ money(s.row.unitPrice) }}</template></el-table-column>
                        <el-table-column v-if="detailDiscounted" label="Discount" width="88" align="right"><template slot-scope="s">{{ s.row.discount ? s.row.discount + '%' : '—' }}</template></el-table-column>
                        <el-table-column label="Amount" width="120" align="right"><template slot-scope="s">{{ money(s.row.subTotal) }}</template></el-table-column>
                    </el-table>
                    <el-pagination v-if="detail.lineItems.length > liPageSize" small background layout="total, prev, pager, next"
                        :total="detail.lineItems.length" :page-size="liPageSize" :current-page="liPage"
                        class="cn-li-pager" @current-change="p => liPage = p" />

                    <!-- the remark: the dashboard's own note, edited in place (2026-12-31; "Reason" before) -->
                    <remark-section :key="'rk' + detail._id" :value="detail.remark || ''" :can-edit="canManage" :save="saveRemark" />

                    <div class="cn-sub">Applied to <span v-if="detail.applications.length" class="cn-count">({{ detail.applications.length }})</span></div>
                    <el-table v-if="detail.applications.length" :data="detail.applications" size="mini" border>
                        <el-table-column label="Order" min-width="200">
                            <template slot-scope="s">
                                <el-link type="primary" :underline="false" title="Open this order" @click="openOrder(s.row)">{{ s.row.invoiceNumber || '—' }}</el-link>
                            </template>
                        </el-table-column>
                        <el-table-column label="Date" width="130"><template slot-scope="s">{{ dateOnly(s.row.date) }}</template></el-table-column>
                        <el-table-column label="Amount" width="130" align="right"><template slot-scope="s">{{ money(s.row.amount) }}</template></el-table-column>
                        <el-table-column label="By" width="150" show-overflow-tooltip><template slot-scope="s">{{ s.row.appliedBy || '—' }}</template></el-table-column>
                    </el-table>
                    <div v-else-if="detail.state === 'pending'" class="cn-empty">Waiting for approval — its credit can't be applied yet.</div>
                    <div v-else class="cn-empty">
                        Nothing applied yet — open one of {{ detail.customerName || 'the customer' }}'s unpaid orders on Sales Orders and use <b>Apply Credit</b>.
                    </div>
                </template>
            </div>
            <span slot="footer">
                <!-- only one made here, and only while none of its credit is applied -->
                <el-tooltip v-if="canManage && detail && detail.madeHere" placement="top" :disabled="!!detail.canDelete" :content="detail.deleteBlock || ''">
                    <span class="cn-del-wrap">
                        <el-button size="small" type="danger" plain icon="el-icon-delete" :disabled="!detail.canDelete" :loading="deleting" @click="removeNote">Delete</el-button>
                    </span>
                </el-tooltip>
                <el-button v-if="canEmail && detail && detail.lineItems && detail.state !== 'pending'" size="small" icon="el-icon-message" @click="openEmail(detail)">Email</el-button>
                <el-button v-if="detail && detail.lineItems" size="small" icon="el-icon-document" :loading="pdfBuilding" @click="showPdf(detail)">View PDF</el-button>
                <el-button size="small" @click="detailVisible = false">Close</el-button>
                <el-button v-if="canApprove && detail && detail.lineItems && detail.state === 'pending'" size="small" type="primary" icon="el-icon-check"
                    :loading="approving === detail._id" @click="approve(detail)">Approve</el-button>
            </span>
        </el-dialog>

        <!-- Credit note PDF preview (InFlow's own PDF, or one drawn from the credit note) -->
        <el-dialog :title="(pdfTitle || 'Credit note') + ' — Credit Note PDF'" :visible.sync="pdfVisible" width="60%" top="7vh"
            append-to-body @closed="onPdfClosed">
            <div class="cn-pdf-wrap">
                <iframe v-if="pdfUrl" :src="pdfUrl" class="cn-pdf-frame" title="PDF preview" />
            </div>
            <span slot="footer">
                <span v-if="pdfGenerated" class="cn-pdf-note"><i class="el-icon-info" /> Made from the credit note — it has no InFlow PDF</span>
                <el-link v-if="pdfUrl && !pdfGenerated" type="primary" :href="pdfUrl" target="_blank" rel="noopener" :underline="false" class="cn-pdf-open"><i class="el-icon-top-right" /> Open in new tab</el-link>
                <el-button v-if="pdfGenerated" size="small" type="primary" icon="el-icon-download" @click="downloadGeneratedPdf">Download</el-button>
                <el-button size="small" @click="pdfVisible = false">Close</el-button>
            </span>
        </el-dialog>

        <email-invoice-dialog :visible.sync="emailVisible" :order="emailOrder" @sent="onEmailed" />

        <new-credit-note-dialog :visible.sync="newVisible" :customers="filters.customers"
            :vendor-options="filters.vendorOptions" :default-vendor="filters.defaultVendor"
            :customer-vendors="filters.customerVendors" :view-vendor="query.vendor" :customer-discounts="filters.customerDiscounts" :preset-customer="query.customer" @created="onCreated" />
    </div>
</template>

<script>
import { getInflowCreditNotes, getInflowCreditNote, deleteInflowCreditNote, approveInflowCreditNote, updateInflowCreditRemark, updateInflowOrderDiscount, getInflowFilters } from '@/api/inflow'
import { discBad, discNum, discText } from '@/utils/inflowOrderLines'
import { inflowInvoiceNumberText } from '@/utils/inflowInvoicePdf'
import invoicePdfMixin from './invoicePdfMixin'
import EmailInvoiceDialog from './components/EmailInvoiceDialog'
import NewCreditNoteDialog from './components/NewCreditNoteDialog'
import RemarkSection from './components/RemarkSection'

export default {
    name: 'InflowCreditNotes',
    components: { EmailInvoiceDialog, NewCreditNoteDialog, RemarkSection },
    // no InFlow PDF → a credit note drawn from the document (./invoicePdfMixin)
    mixins: [invoicePdfMixin],
    data() {
        return {
            // the vendor heading was changed by hand (the default no longer applies)
            vendorPicked: false,
            loading: false,
            rows: [],
            total: 0,
            // how many credit notes each state holds under the other filters
            stateCounts: null,
            filters: { customers: [], vendors: [], vendorOptions: [], defaultVendor: '', customerVendors: {}, customerDiscounts: {} },
            discSaving: false,
            dateRange: [],
            query: {
                page: 1, pageSize: 25,
                search: '', customer: '', vendor: '', state: '',
                dateFrom: '', dateTo: '', sort: 'invoiceDate', order: 'desc'
            },
            detailVisible: false, detail: null, detailLoading: false, deleting: false,
            // the credit note being approved (its id)
            approving: '',
            liPage: 1, liPageSize: 50,
            pdfVisible: false, pdfUrl: '', pdfTitle: '', pdfFor: '',
            emailVisible: false, emailOrder: null,
            newVisible: false,
            wasAway: false
        }
    },
    computed: {
        // Conditions, not v-hasPermi: that directive takes its element out of
        // the page itself and a later redraw beside it then fails.
        canManage() { return this.holdsPerm('inflow:order:payment') },
        // a dashboard-made credit note none of which is used yet
        // some line of this credit note has a discount
        detailDiscounted() {
            const o = this.detail
            return !!o && (Number(o.discountPercent) > 0 || (o.source === 'upload' && (o.lineItems || []).some(l => Number(l.discount) > 0)))
        },
        canChangeDiscount() {
            const d = this.detail
            return !!d && this.canManage && !!d.madeHere && !(d.applications || []).length && !(Number(d.appliedAmount) > 0)
        },
        // approving a Pending credit note has its own permission
        canApprove() { return this.holdsPerm('inflow:credit:approve') },
        canEmail() { return this.holdsPerm('inflow:order:create') || this.holdsPerm('inflow:order:payment') },
        stateTabs() {
            const c = this.stateCounts
            const tab = (key, label, value) => ({ key, label, value, count: c ? Number(c[key]) || 0 : null })
            return [tab('all', 'All', ''), tab('pending', 'Pending', 'pending'), tab('available', 'Credit left', 'available'), tab('used', 'Used', 'used')]
        },
        hasFilters() {
            const q = this.query
            return !!(String(q.search || '').trim() || q.customer || q.dateFrom || q.dateTo)
        },
        // The vendors the heading offers: those with orders, and the default one.
        vendorChoices() {
            const list = (this.filters.vendors || []).slice()
            for (const v of [this.filters.defaultVendor, this.query.vendor]) if (v && list.indexOf(v) === -1) list.push(v)
            return list.sort((a, b) => a.localeCompare(b))
        },
        pagedLines() {
            const all = (this.detail && this.detail.lineItems) || []
            return all.slice((this.liPage - 1) * this.liPageSize, this.liPage * this.liPageSize)
        },
        appliedNote() {
            const n = ((this.detail && this.detail.applications) || []).length
            return n ? 'to ' + n + ' order' + (n === 1 ? '' : 's') : 'nothing applied yet'
        }
    },
    watch: {
        // asked for another credit note while this page is the one shown
        // (the page is not made or activated again for that)
        '$route.query.open'(v) {
            if (v && this.$route.name === 'InflowCreditNotes') this.maybeOpenFromQuery()
        }
    },
    created() {
        if (this.$route.query.customer) this.query.customer = String(this.$route.query.customer)
        // The list starts on the default vendor (E N F), so it waits for the
        // vendors. A link to one customer's credit notes shows all vendors.
        this.loadFilters().then(() => {
            if (!this.vendorPicked && !this.query.customer) this.query.vendor = this.filters.defaultVendor || ''
            this.load()
        })
        this.maybeOpenFromQuery()
    },
    // Keep-alive: ?open=<id> must also work when the page is revisited, and
    // coming back reads the list again (credit is applied on Sales Orders).
    deactivated() {
        this.wasAway = true
    },
    activated() {
        if (this.wasAway) { this.wasAway = false; this.load() }
        this.maybeOpenFromQuery()
    },
    methods: {
        async loadFilters() {
            try {
                const r = await getInflowFilters()
                if (r && r.success) {
                    this.filters = {
                        customers: r.customers || [], vendors: r.vendors || [], vendorOptions: r.vendorOptions || r.vendors || [],
                        defaultVendor: r.defaultVendor || '', customerVendors: r.customerVendors || {},
                        customerDiscounts: r.customerDiscounts || {}
                    }
                }
            } catch (e) { /* non-fatal */ }
        },
        async load() {
            this.loading = true
            try {
                const r = await getInflowCreditNotes(this.query)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.rows = r.rows || []
                this.total = r.total || 0
                this.stateCounts = r.stateCounts || null
            } catch (e) {
                this.fail(e, 'Failed to load the credit notes')
            } finally {
                this.loading = false
            }
        },
        reload() { this.query.page = 1; this.load() },
        pickVendor(v) {
            this.vendorPicked = true
            if (v === this.query.vendor) return
            this.query.vendor = v
            this.reload()
        },
        // A credit note's number as the list shows it: ICN-10001-(ref), like its PDF.
        noteNoText(row) { return inflowInvoiceNumberText(row) },
        setState(v) {
            if (this.query.state === v) return
            this.query.state = v
            this.reload()
        },
        onPage(p) { this.query.page = p; this.load() },
        onSize(s) { this.query.pageSize = s; this.query.page = 1; this.load() },
        onSort({ prop, order }) {
            const ok = ['invoiceNumber', 'customerName', 'invoiceDate', 'creditAmount', 'applied', 'available']
            if (order && ok.includes(prop)) { this.query.sort = prop; this.query.order = order === 'ascending' ? 'asc' : 'desc' } else { this.query.sort = 'invoiceDate'; this.query.order = 'desc' }
            this.query.page = 1
            this.load()
        },
        onDateRange(v) {
            this.query.dateFrom = v && v[0] ? v[0] : ''
            this.query.dateTo = v && v[1] ? v[1] : ''
            this.reload()
        },
        resetFilters() {
            this.dateRange = []
            Object.assign(this.query, { search: '', customer: '', state: '', dateFrom: '', dateTo: '', page: 1 })
            this.load()
        },
        // ?open=<id> opens that credit note (from an order's payment, the
        // Customer page). Applied once, then stripped from the URL.
        maybeOpenFromQuery() {
            const q = this.$route.query || {}
            if (!q.open) return
            const id = String(q.open)
            this.$router.replace({ query: {} })
            // already on its way (the route watcher and the page coming back both ask)
            if (this.detailVisible && this.detail && String(this.detail._id) === id) return
            this.openDetail({ _id: id })
        },
        async openDetail(row) {
            const id = row && row._id
            if (!id) return
            this.detailVisible = true
            this.detail = row
            this.liPage = 1
            this.detailLoading = true
            try {
                const r = await getInflowCreditNote(id)
                if (!r || r.success === false || !r.creditNote) throw new Error((r && r.message) || 'Failed')
                // another one was opened meanwhile: that one's load wins
                if (!this.detail || String(this.detail._id) !== String(id)) return
                this.detail = r.creditNote
            } catch (e) {
                this.detailVisible = false
                this.fail(e, 'Failed to load the credit note')
            } finally {
                this.detailLoading = false
            }
        },
        // (openPdf / showGeneratedPdf come from invoicePdfMixin)
        async loadOrderForPdf(id) {
            const r = await getInflowCreditNote(id)
            return r && r.success !== false ? r.creditNote : null
        },
        async showPdf(row) {
            this.pdfFor = row && row._id
            await this.openPdf(row)
            this.pdfFor = ''
        },
        openEmail(row) {
            if (!row || !row._id) return
            this.emailOrder = row
            this.emailVisible = true
        },
        onEmailed({ id, entry }) {
            const row = this.rows.find(r => r._id === id)
            if (row) { this.$set(row, 'emailedAt', entry.at); this.$set(row, 'emailedTo', entry.to) }
            if (this.detail && this.detail._id === id) { this.$set(this.detail, 'emailedAt', entry.at); this.$set(this.detail, 'emailedTo', entry.to) }
        },
        // the order a part of the credit went to
        openOrder(app) {
            if (!app || !app.invoiceId) return
            this.detailVisible = false
            this.$router.push({ path: '/inflow/salesOrders', query: { open: String(app.invoiceId) } })
        },
        onCreated(r) {
            const bits = [`Credit note ${r.invoiceNumber} created — ${this.money(r.creditAmount)} credit${r.pending ? ', waiting for approval' : ''}`]
            if (r.neverOrdered) bits.push(`${r.neverOrdered} item${r.neverOrdered === 1 ? '' : 's'} never ordered by the customer`)
            this.$message({ type: r.neverOrdered ? 'warning' : 'success', message: bits.join(' · '), duration: r.neverOrdered ? 7000 : 3000, showClose: true })
            this.query.page = 1
            this.load()
            this.loadFilters()
            if (r.id) this.openDetail({ _id: String(r.id), invoiceNumber: r.invoiceNumber })
        },
        // A Pending credit note gives no credit until this (inflow:credit:approve).
        async approve(row) {
            if (!row || !row._id || this.approving) return
            const id = String(row._id)
            try {
                await this.$confirm(
                    `Approve credit note ${row.invoiceNumber} — ${this.money(row.creditAmount)} credit for ${row.customerName || 'the customer'}?`,
                    'Approve credit note', { confirmButtonText: 'Approve', cancelButtonText: 'Cancel', type: 'info' })
            } catch (e) { return }
            this.approving = id
            try {
                const r = await approveInflowCreditNote(id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(`Credit note ${row.invoiceNumber} approved`)
            } catch (e) {
                this.fail(e, 'Failed to approve the credit note')
            } finally {
                this.approving = ''
            }
            // approved, or it changed meanwhile (someone else approved or deleted it): show what is true now
            this.load()
            if (this.detailVisible && this.detail && String(this.detail._id) === id) this.refreshDetail(id)
        },
        // the open credit note, read again without closing it
        async refreshDetail(id) {
            try {
                const r = await getInflowCreditNote(id)
                if (r && r.success !== false && r.creditNote && this.detail && String(this.detail._id) === String(id)) this.detail = r.creditNote
            } catch (e) {
                // gone meanwhile
                if (this.detail && String(this.detail._id) === String(id)) this.detailVisible = false
            }
        },
        async removeNote() {
            const d = this.detail
            if (!d || !d.canDelete || this.deleting) return
            try {
                await this.$confirm(
                    `Delete credit note ${d.invoiceNumber} — ${this.money(d.creditAmount)} for ${d.customerName}? The customer loses this credit. This can't be undone.`,
                    'Delete credit note', { confirmButtonText: 'Delete', cancelButtonText: 'Cancel', type: 'warning', confirmButtonClass: 'el-button--danger' })
            } catch (e) { return }
            this.deleting = true
            try {
                const r = await deleteInflowCreditNote(d._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(`Credit note ${d.invoiceNumber} deleted`)
                this.detailVisible = false
                this.load()
            } catch (e) {
                this.fail(e, 'Failed to delete the credit note')
                // it may have changed meanwhile (credit applied): show it as it is now
                if (this.detailVisible) this.openDetail(d)
            } finally {
                this.deleting = false
            }
        },
        // Save the open credit note's remark ('' removes it) → the saved text.
        // Change this credit note's discount rate; its customer's stays.
        editDiscount() {
            const note = this.detail
            if (!note || this.discSaving) return
            this.$prompt('Discount for every line of this credit note (%)', 'Discount', {
                inputValue: discText(note.discountPercent), inputPlaceholder: '0',
                inputValidator: v => !discBad(v) || 'A percentage from 0 to 100',
                confirmButtonText: 'Save', cancelButtonText: 'Cancel'
            }).then(async ({ value }) => {
                this.discSaving = true
                try {
                    const r = await updateInflowOrderDiscount(note._id, discNum(value))
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    if (r.changed === false) { this.$message.info('Nothing changed'); return }
                    this.$message.success(r.discountPercent ? `Discount ${r.discountPercent}% — credit ${this.money(-r.totalAmount)}` : `Discount removed — credit ${this.money(-r.totalAmount)}`)
                    this.openDetail({ _id: note._id })
                    this.load()
                } catch (e) {
                    this.fail(e, 'Failed to change the discount')
                } finally {
                    this.discSaving = false
                }
            }).catch(() => {})
        },
        async saveRemark(text) {
            const note = this.detail
            const r = await updateInflowCreditRemark(note._id, text)
            if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
            this.$set(note, 'remark', r.remark || '')
            return r.remark || ''
        },
        lineClass({ row }) { return row && row.neverOrdered ? 'cn-line-never' : '' },
        stateTag(s) { return { pending: 'warning', open: 'success', partial: 'warning', used: 'info' }[s] || 'info' },
        stateLabel(s) { return { pending: 'Pending', open: 'Available', partial: 'Partly used', used: 'Used' }[s] || s },
        // Pending is drawn as an outline, so it does not read as "Partly used"
        stateEffect(s) { return s === 'pending' ? 'plain' : 'light' },
        holdsPerm(perm) {
            const perms = (this.$store && this.$store.getters && this.$store.getters.permissions) || []
            const r = perm.split(':')
            return perms.some(p => {
                if (p === '*:*:*' || p === perm) return true
                const g = String(p).split(':')
                if (g.length !== r.length) return false
                return g.every((seg, i) => seg === '*' || seg === r[i])
            })
        },
        // A request that failed is already reported by the request layer
        // (utils/request); only a "success: false" answer is reported here.
        fail(e, fallback) {
            if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error((e && e.message) || fallback)
        },
        dateStr(o) {
            if (o && o.invoiceDateRaw) return o.invoiceDateRaw
            if (o && o.invoiceDate) { const d = new Date(o.invoiceDate); if (!isNaN(d)) return d.toLocaleDateString('en-AU') }
            return '—'
        },
        dateOnly(v) { if (!v) return '—'; const d = new Date(v); return isNaN(d) ? '—' : d.toLocaleDateString('en-AU') },
        dateTime(v) {
            const d = new Date(v)
            if (!v || isNaN(d)) return ''
            return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
                d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
        },
        money(v) {
            const n = Number(v)
            if (!isFinite(n)) return '—'
            return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        }
    }
}
</script>

<style lang="scss" scoped>
.credit-notes { padding: 12px 16px; }
.cn-vhead { display: flex; align-items: center; margin-bottom: 10px; }
.cn-vhead-name { font-size: 18px; font-weight: 600; color: #303133; line-height: 28px; cursor: pointer; outline: none; &:hover { color: #1890ff; } }
.cn-vhead-arrow { font-size: 14px; margin-left: 8px; color: #909399; }
.cn-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.f-search { width: 370px; }
.f-sel-w { width: 170px; }
.f-date { width: 240px; }
.cn-spacer { flex: 1; }
.cn-reset { padding-left: 4px; padding-right: 4px; color: #909399; &:hover { color: #1890ff; } }
.cn-pager { margin-top: 10px; text-align: right; }
// the tab bar on top of the table (as on Sales Orders)
.cn-bar {
    display: flex; align-items: center; min-height: 40px; padding: 0 14px 0 4px;
    border: 1px solid #ebeef5; border-bottom: none; border-radius: 6px 6px 0 0; background: #fff;
}
.cn-tabs { display: flex; align-items: stretch; }
.cn-tab {
    appearance: none; border: none; background: none; font: inherit; cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px;
    height: 40px; padding: 0 12px; margin-bottom: -1px;
    font-size: 13px; color: #606266; white-space: nowrap;
    border-bottom: 2px solid transparent; transition: color .15s, border-color .15s;
    &:hover { color: #1890ff; }
    &:focus { outline: none; }
    &:focus-visible { box-shadow: inset 0 0 0 2px #bae0ff; border-radius: 4px; }
    &.is-empty { color: #b1b5bd; }
    &.is-active { color: #1890ff; font-weight: 600; border-bottom-color: #1890ff; }
}
.cn-tab-n {
    min-width: 18px; padding: 0 6px; border-radius: 9px;
    font-size: 11px; font-weight: 500; line-height: 18px; text-align: center;
    background: #f0f2f5; color: #909399;
}
.cn-tab-available:not(.is-empty) .cn-tab-n { background: #f0f9eb; color: #67c23a; }
.cn-tab-pending:not(.is-empty) .cn-tab-n { background: #fdf6ec; color: #e6a23c; }
.cn-tab.is-empty .cn-tab-n { background: #f5f6f8; color: #c0c4cc; }
.cn-table { border-radius: 0 0 6px 6px; }
.cn-no { line-height: 1.3; }
.cn-vendor { font-size: 11px; color: #909399; line-height: 1.3; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cn-ref-head { margin-left: 10px; padding: 1px 7px; border-radius: 3px; background: #f4f4f5; color: #606266; font-size: 12px; vertical-align: middle; }
.cn-never-ico { margin-left: 6px; color: #f56c6c; font-size: 13px; cursor: help; }
.cn-mailed { color: #67C23A; margin-left: 6px; font-size: 13px; }
.cn-dim { color: #c0c4cc; }
.cn-avail { color: #67c23a; font-weight: 600; }
.cn-actions {
    display: flex; align-items: center; gap: 12px; white-space: nowrap;
    .el-button { margin-left: 0; padding: 2px 0; }
    .cn-approve { color: #e6a23c; font-weight: 600; &:hover, &:focus { color: #cf9236; } }
}
// detail
.cn-detail { min-height: 200px; }
.cn-no-fixed { margin-left: 8px; font-size: 13px; color: #c0c4cc; cursor: help; vertical-align: middle; }
.cn-head-tag { margin-left: 10px; vertical-align: middle; }
.cn-figs { display: flex; gap: 10px; margin-bottom: 14px; }
.cn-fig {
    flex: 1 1 0; min-width: 0; padding: 10px 14px 9px;
    border: 1px solid #ebeef5; border-radius: 6px; background: #fafbfc;
}
.cn-fig-l { font-size: 12px; color: #909399; }
.cn-fig-v { margin-top: 2px; font-size: 20px; line-height: 28px; font-weight: 600; color: #303133; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cn-fig-none { color: #c0c4cc; }
.cn-fig-s { margin-top: 2px; min-height: 20px; font-size: 12px; line-height: 20px; color: #909399; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cn-fig-avail { border-color: #c2e7b0; background: #f6fbf3; .cn-fig-v { color: #67c23a; } }
.cn-fig-pending { border-color: #f5dab1; background: #fdf9f2; .cn-fig-v { color: #c0c4cc; } .cn-fig-s { color: #e6a23c; } }
.cn-desc {
    margin-bottom: 2px;
    ::v-deep .el-descriptions-item__label { padding-bottom: 2px; font-size: 12px; color: #909399; font-weight: normal; }
    .cn-disc-val { margin-right: 8px; }
    .cn-disc-link { font-size: 12px; vertical-align: baseline; }
    ::v-deep .el-descriptions-item__content { padding-bottom: 8px; color: #303133; word-break: break-word; }
    ::v-deep .el-descriptions-item__cell { vertical-align: top; }
}
.cn-never-alert { margin: 2px 0 4px; }
.cn-sub { font-weight: 600; font-size: 13px; color: #303133; margin: 14px 0 6px; }
.cn-count { color: #909399; font-weight: normal; }
.cn-empty { color: #909399; font-size: 12px; b { color: #606266; } }
.cn-li-desc { color: #303133; line-height: 1.4; white-space: pre-line; }
.cn-li-code { color: #303133; font-family: Menlo, Consolas, monospace; font-size: 12px; line-height: 1.4; }
.cn-li-sku { font-size: 12px; color: #909399; line-height: 1.3; margin-top: 1px; font-family: Menlo, Consolas, monospace; }
.cn-li-pager { margin-top: 8px; text-align: right; }
.cn-never-tag { margin-left: 6px; font-weight: 600; vertical-align: middle; i { margin-right: 3px; } }
::v-deep .cn-line-never > td { background: #fff7f5 !important; }
.cn-del-wrap { float: left; }
.cn-pdf-wrap { height: 72vh; background: #f2f3f5; }
.cn-pdf-frame { width: 100%; height: 100%; border: none; display: block; }
.cn-pdf-open { margin-right: 12px; }
.cn-pdf-note { float: left; line-height: 32px; font-size: 12px; color: #909399; i { margin-right: 4px; } }
</style>
<style lang="scss">
/* the vendor menu is drawn in <body>: the current vendor is marked */
.io-vhead-menu .el-dropdown-menu__item.is-current { color: #1890ff; font-weight: 600; }
</style>
