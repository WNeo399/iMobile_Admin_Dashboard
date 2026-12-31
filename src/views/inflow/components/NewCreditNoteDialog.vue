<template>
    <!-- New credit note (user ask 2026-12-30). The lines are typed as positive
         quantities and prices; the server saves them in InFlow's shape (a
         negative quantity per line). A line is typed as in New Order (user
         2026-12-30): our SKU, searched in the Zoho products (picking one fills
         the SKU and the description), and a description — no barcode. Each
         line is checked against what the customer was supplied before: an
         item they never ordered gets a warning label, and that is all — they
         may have bought it on another platform of ours, or we take back
         something we never sold them, so nothing is asked when saving. -->
    <el-dialog title="New Credit Note" :visible="visible" width="1080px" top="5vh" append-to-body
        :close-on-click-modal="false" @open="reset" @update:visible="v => $emit('update:visible', v)">
        <el-form label-position="top" size="small" class="cn-form" @submit.native.prevent>
            <div class="cn-grid">
                <el-form-item label="Credit note number">
                    <el-input :value="nextNumber || 'ICN- (next number)'" readonly class="cn-no"
                        title="Given by the system when the credit note is saved. It can't be changed.">
                        <template slot="suffix"><span class="cn-no-auto">Auto</span></template>
                    </el-input>
                </el-form-item>
                <el-form-item>
                    <span slot="label">Reference<span class="cn-lbl-note">optional</span></span>
                    <el-input v-model="form.customNumber" maxlength="60" clearable placeholder="Your own number — e.g. the return's RMA" />
                </el-form-item>
                <el-form-item label="Date">
                    <el-date-picker v-model="form.invoiceDate" type="date" format="dd/MM/yyyy" value-format="dd/MM/yyyy"
                        :clearable="false" class="cn-full" />
                </el-form-item>
                <el-form-item required>
                    <span slot="label">Company<span v-if="vendorNote" class="cn-lbl-note">{{ vendorNote }}</span></span>
                    <el-select v-model="form.vendor" filterable placeholder="Pick a company" class="cn-full" @change="vendorTouched = true">
                        <el-option v-for="v in vendorOptions" :key="v" :label="v" :value="v" />
                    </el-select>
                </el-form-item>
                <el-form-item label="Customer" required class="cn-span2">
                    <el-select v-model="form.customerName" filterable placeholder="Pick the customer the credit is for" class="cn-full"
                        @change="onCustomer">
                        <el-option v-for="c in customers" :key="c" :label="c" :value="c" />
                    </el-select>
                </el-form-item>
                <el-form-item class="cn-span2">
                    <span slot="label">Remark<span class="cn-lbl-note">optional</span></span>
                    <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="2000" resize="none" class="cn-remark"
                        placeholder="e.g. why the credit is given — faulty screens returned" />
                </el-form-item>
            </div>
        </el-form>

        <div class="cn-head">
            <span class="cn-title">Items to credit</span>
            <span class="cn-meta"><b>{{ liveRows.length }}</b> line{{ liveRows.length === 1 ? '' : 's' }} ·
                <b>{{ units.toLocaleString() }}</b> unit{{ units === 1 ? '' : 's' }}</span>
        </div>
        <el-table ref="table" :data="rows" size="mini" border :max-height="360" class="cn-table" :row-class-name="rowClass">
            <el-table-column type="index" width="40" align="center" />
            <!-- Our own SKU, as in New Order: search the Zoho products; picking
                 one fills the SKU and the description. -->
            <el-table-column label="SKU" width="150">
                <template slot-scope="s">
                    <el-autocomplete v-model="s.row.imbSku" size="mini" value-key="sku" class="cn-mono cn-sku cn-full"
                        :fetch-suggestions="fetchSku" :debounce="400" :trigger-on-focus="false"
                        popper-class="cn-sku-suggestions" placeholder="optional"
                        @input="onSkuInput(s.row)" @select="onPickProduct(s.row, $event)" @blur="s.row.searching = false">
                        <template slot-scope="{ item }">
                            <div class="sku-suggestion" :title="item.name">
                                <img v-if="item.imgUrl" :src="item.imgUrl" class="sku-suggestion-img" @error="$event.target.style.display = 'none'" />
                                <div v-else class="sku-suggestion-img sku-suggestion-img-ph"><i class="el-icon-picture-outline" /></div>
                                <div class="sku-suggestion-info">
                                    <div class="sku-suggestion-name">{{ item.name }}</div>
                                    <div class="sku-suggestion-sku">{{ item.sku || 'no SKU' }}</div>
                                </div>
                            </div>
                        </template>
                    </el-autocomplete>
                </template>
            </el-table-column>
            <el-table-column label="Description" min-width="330">
                <template slot-scope="s">
                    <el-input v-model="s.row.description" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" resize="none" placeholder="Item description" class="cn-desc"
                        :class="{ 'cn-bad': !blank(s.row) && !hasName(s.row) }" @input="queueCheck" />
                    <!-- While words are typed in the SKU box to find a product,
                         they are not an item yet: no error, no label. -->
                    <div v-if="err(s.row) && !s.row.searching" class="cn-err">{{ err(s.row) }}</div>
                    <!-- the answer of the check, for the item as it is typed now -->
                    <template v-if="checked(s.row)">
                        <div v-if="s.row.check.ordered === false && !s.row.searching" class="cn-never">
                            <el-tag size="mini" type="danger" effect="dark" class="cn-never-tag"><i class="el-icon-warning" /> Never Ordered</el-tag>
                        </div>
                        <div v-else-if="s.row.check.ordered && s.row.check.item" class="cn-was">
                            <i class="el-icon-circle-check" /> Ordered {{ s.row.check.item.qty }} · last {{ s.row.check.item.lastNumber }}{{ s.row.check.item.lastDate ? ', ' + dateOnly(s.row.check.item.lastDate) : '' }} at {{ money(s.row.check.item.lastPrice) }}<template
                                v-if="s.row.check.by === 'description'"> · matched by its description</template>
                        </div>
                    </template>
                </template>
            </el-table-column>
            <el-table-column label="Qty" width="110" align="center">
                <template slot-scope="s">
                    <qty-stepper v-model="s.row.quantity" class="cn-num" :bad="qtyBad(s.row)" />
                </template>
            </el-table-column>
            <el-table-column label="Unit Price" width="104" align="right">
                <template slot-scope="s">
                    <el-input v-model="s.row.unitPrice" size="mini" inputmode="decimal" placeholder="0.00" class="cn-num cn-price"
                        :class="{ 'cn-bad': priceBad(s.row), 'cn-auto': isAutoPrice(s.row) }"
                        :title="isAutoPrice(s.row) ? s.row.autoFrom : ''"
                        @focus="$event.target.select()" @keyup.enter.native="onPriceEnter(s.$index)" />
                </template>
            </el-table-column>
            <el-table-column label="Disc %" width="76" align="right">
                <template slot-scope="s">
                    <el-input v-model="s.row.discount" size="mini" inputmode="decimal" placeholder="0" class="cn-num cn-linedisc"
                        :class="{ 'cn-bad': discBad(s.row.discount) }" @focus="$event.target.select()" @input="discTouched = true" />
                </template>
            </el-table-column>
            <el-table-column label="Credit" width="104" align="right">
                <template slot-scope="s"><span :class="{ 'cn-dim': blank(s.row) }">{{ money(net(s.row)) }}</span></template>
            </el-table-column>
            <el-table-column width="42" align="center">
                <template slot-scope="s">
                    <el-button type="text" size="mini" icon="el-icon-delete" class="cn-del" title="Remove line" @click="remove(s.$index)" />
                </template>
            </el-table-column>
        </el-table>
        <div class="cn-add" @click="add(true)">
            <i class="el-icon-plus" /> Add line
        </div>

        <div class="cn-foot">
            <div class="cn-foot-left">
                <div v-if="checking" class="cn-checking"><i class="el-icon-loading" /> Checking the items…</div>
            </div>
            <div class="cn-totals">
                <!-- the discount rate: the customer's own, changeable for this credit note (2026-12-31) -->
                <div class="cn-tot-row">
                    <span>Discount</span>
                    <span class="cn-disc">
                        <span v-if="totals.discountAmount" class="cn-disc-amt">−{{ money(totals.discountAmount) }}</span>
                        <el-input v-model="allRate" size="mini" class="cn-disc-input" :class="{ 'cn-disc-bad': discWrong }"
                            :placeholder="mixed ? 'Mixed' : '0'" title="Sets this rate on every line" @focus="$event.target.select()" @input="discTouched = true">
                            <template slot="append">%</template>
                        </el-input>
                    </span>
                </div>
                <div class="cn-tot-row"><span>Subtotal</span><span>{{ money(totals.subtotal) }}</span></div>
                <div class="cn-tot-row">
                    <el-checkbox v-model="form.includeTax" class="cn-gst">GST (10%)</el-checkbox>
                    <span :class="{ 'cn-dim': !form.includeTax }">{{ money(totals.tax) }}</span>
                </div>
                <div class="cn-tot-row cn-grand"><span>Credit to the customer</span><span>{{ money(totals.totalAmount) }}</span></div>
            </div>
        </div>
        <span slot="footer">
            <span class="cn-note">{{ saveNote }}</span>
            <el-button size="small" @click="$emit('update:visible', false)">Cancel</el-button>
            <el-button size="small" type="primary" :loading="saving" :disabled="!canSave" @click="save">Create Credit Note</el-button>
        </span>
    </el-dialog>
</template>

<script>
import { getInflowNextCreditNumber, checkInflowCreditLines, createInflowCreditNote } from '@/api/inflow'
import { searchProducts } from '@/api/zoho/products/product'
import { editRow, rowBlank, rowHasName, rowError, rowSub, rowNet, commonRate, ratesMixed, setAllRates, qtyBad, priceBad, lineNum, linesPayload, totalsOf, discNum, discBad, discText } from '@/utils/inflowOrderLines'
import QtyStepper from './QtyStepper'

const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase()
// what the check looks at: the item a line names
const identity = (r) => [norm(r.imbSku), norm(r.description)].join('|')
const text = (v) => String(v == null ? '' : v).trim()
// check: the server's answer for this line; checkKey: the item it was given
// for; pricedFor: the item whose price was last put in Unit Price (autoFrom
// says); searching: words are being typed in the SKU box to find a product
const newRow = (discount) => Object.assign(editRow(), { check: null, checkKey: '', pricedFor: '', autoFrom: '', searching: false, discount: discount || '' })

export default {
    name: 'InflowNewCreditNoteDialog',
    components: { QtyStepper },
    props: {
        visible: { type: Boolean, default: false },
        customers: { type: Array, default: () => [] },
        vendorOptions: { type: Array, default: () => [] },
        // the vendor marked Default on the Vendor page, and each customer's own
        defaultVendor: { type: String, default: '' },
        // the company being viewed on the page: what a new credit note starts with
        viewVendor: { type: String, default: '' },
        customerVendors: { type: Object, default: () => ({}) },
        // lower-case customer name → their discount rate (%)
        customerDiscounts: { type: Object, default: () => ({}) },
        // start with this customer (the list is filtered on it)
        presetCustomer: { type: String, default: '' }
    },
    data() {
        return {
            form: { customNumber: '', invoiceDate: '', vendor: '', customerName: '', remark: '', includeTax: true, discountPercent: '' },
            // the Discount box was typed in: a change of customer leaves it
            discTouched: false,
            rows: [newRow()],
            nextNumber: '',
            // the customer's price list ({ key, label }), told by the check
            priceList: null,
            vendorTouched: false, vendorFrom: '',
            checking: false, saving: false
        }
    },
    watch: {
        // a line filled in gets an empty one under it, ready to type (user 2026-12-31)
        needsLine(v) { if (v && this.visible) this.rows.push(newRow(this.form.discountPercent)) }
    },
    computed: {
        needsLine() { return !this.rows.length || !rowBlank(this.rows[this.rows.length - 1]) },
        liveRows() { return this.rows.filter(r => !rowBlank(r)) },
        units() { return this.liveRows.reduce((s, r) => s + lineNum(r.quantity), 0) },
        totals() { return totalsOf(this.rows, this.form.includeTax, 0) },
        // the one box that sets a rate on every line (form.discountPercent = what a new line starts with)
        allRate: {
            get() { return commonRate(this.rows) },
            set(v) { this.form.discountPercent = v; setAllRates(this.rows, v) }
        },
        mixed() { return ratesMixed(this.rows) },
        discWrong() { return this.rows.some(r => !rowBlank(r) && discBad(r.discount)) },
        badRows() { return this.rows.filter(r => rowError(r)).length },
        vendorNote() {
            if (this.vendorTouched || !this.form.vendor) return ''
            return this.vendorFrom
        },
        canSave() {
            const f = this.form
            return !this.saving && !!String(f.customerName || '').trim() && !!String(f.vendor || '').trim() &&
                this.liveRows.length > 0 && !this.badRows && !this.discWrong && this.totals.totalAmount > 0
        },
        saveNote() {
            if (!String(this.form.customerName || '').trim()) return 'Pick the customer'
            if (!String(this.form.vendor || '').trim()) return 'Pick the company'
            if (!this.liveRows.length) return 'Add the items to credit'
            if (this.badRows) return `${this.badRows} line${this.badRows === 1 ? ' needs' : 's need'} fixing`
            if (!(this.totals.totalAmount > 0)) return 'Give at least one line a price'
            return ''
        }
    },
    beforeDestroy() {
        clearTimeout(this.checkTimer)
    },
    methods: {
        reset() {
            const d = new Date(); const p = n => String(n).padStart(2, '0')
            this.form = {
                customNumber: '', invoiceDate: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`,
                vendor: '', customerName: '', remark: '', includeTax: true, discountPercent: ''
            }
            this.discTouched = false
            this.rows = [newRow()]
            this.priceList = null
            this.vendorTouched = false
            this.vendorFrom = ''
            this.checking = false
            this.saving = false
            this.checkSeq = 0
            clearTimeout(this.checkTimer)
            this.nextNumber = ''
            getInflowNextCreditNumber().then(r => { if (r && r.success) this.nextNumber = r.number || '' }).catch(() => {})
            this.form.vendor = this.startVendor()
            const preset = String(this.presetCustomer || '').trim()
            if (preset && this.customers.includes(preset)) {
                this.form.customerName = preset
                this.onCustomer()
            }
        },
        blank: rowBlank, hasName: rowHasName, sub: rowSub, net: rowNet, discBad, qtyBad, priceBad,
        // a credit note line has no barcode: it is named by a SKU or a description
        err(r) { return !rowBlank(r) && !rowHasName(r) ? 'Needs a description or a SKU' : rowError(r) },
        money(v) {
            const n = Number(v)
            if (!isFinite(n)) return '—'
            return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        },
        dateOnly(v) { if (!v) return ''; const d = new Date(v); return isNaN(d) ? '' : d.toLocaleDateString('en-AU') },
        // the row's answer belongs to the item as it reads now
        checked(r) { return !!r.check && r.check.ordered != null && r.checkKey === identity(r) },
        // Unit Price still holds the price that was filled in (blue): what
        // the customer last paid, or the price list's
        isAutoPrice(r) { return r.autoPrice != null && text(r.unitPrice) === r.autoPrice },
        // …or nothing: a price may be filled in. A typed price is left alone.
        priceFree(r) { return !text(r.unitPrice) || this.isAutoPrice(r) },
        rowClass({ row }) {
            if (row.searching) return ''
            if (rowError(row)) return 'cn-row-bad'
            return this.checked(row) && row.check.ordered === false ? 'cn-row-never' : ''
        },
        // The customer decides everything the check says: start over on it.
        onCustomer() {
            this.priceList = null
            // the customer's own discount rate, unless one was typed
            if (!this.discTouched) {
                this.form.discountPercent = discText((this.customerDiscounts || {})[String(this.form.customerName || '').trim().toLowerCase()])
                setAllRates(this.rows, this.form.discountPercent)
            }
            // …the prices too: one that was filled in is this customer's again
            this.rows.forEach(r => { r.check = null; r.checkKey = ''; r.pricedFor = '' })
            // the company (user 2026-12-31): the one being viewed; a customer with
            // a company of their own (InFlow → Customer) switches to it. On
            // "All companies": who supplied them last (told by the check), else
            // the one marked Default.
            if (!this.vendorTouched) {
                const own = (this.customerVendors || {})[String(this.form.customerName || '').toLowerCase()]
                this.form.vendor = own || this.startVendor()
                this.vendorFrom = own ? "the customer's company" : ''
            }
            this.runCheck()
        },
        startVendor() { return this.viewVendor && this.vendorOptions.includes(this.viewVendor) ? this.viewVendor : '' },
        queueCheck() {
            clearTimeout(this.checkTimer)
            this.checkTimer = setTimeout(() => this.runCheck(), 350)
        },
        // Ask the server which lines name an item the customer was supplied
        // before. Answers of an older ask, or for a line retyped meanwhile,
        // are dropped.
        async runCheck() {
            clearTimeout(this.checkTimer)
            const customer = String(this.form.customerName || '').trim()
            if (!customer) return
            const seq = this.checkSeq = (this.checkSeq || 0) + 1
            const rows = this.rows.slice()
            const keys = rows.map(identity)
            this.checking = true
            try {
                const r = await checkInflowCreditLines(customer, rows.map(x => ({ imbSku: x.imbSku, description: x.description })))
                if (seq !== this.checkSeq || customer !== String(this.form.customerName || '').trim()) return
                if (!r || r.success === false) return
                this.priceList = r.priceList || null
                if (!this.vendorTouched && !this.form.vendor) {
                    const last = r.lastVendor && this.vendorOptions.find(v => String(v).toLowerCase() === String(r.lastVendor).toLowerCase())
                    if (last) { this.form.vendor = last; this.vendorFrom = 'their last company' } else if (this.defaultVendor && this.vendorOptions.includes(this.defaultVendor)) {
                        this.form.vendor = this.defaultVendor; this.vendorFrom = 'default company'
                    }
                }
                const answers = r.lines || []
                rows.forEach((row, i) => {
                    if (identity(row) !== keys[i] || !this.rows.includes(row)) return
                    row.check = answers[i] || null
                    row.checkKey = keys[i]
                    this.fillFrom(row)
                })
            } catch (e) { /* the label just stays off; saving checks again */ } finally {
                if (seq === this.checkSeq) this.checking = false
            }
        },
        // The answer fills what the line still lacks. An item found in the
        // customer's orders: its description (a SKU typed by hand names
        // itself) and a quantity of 1. The price — once per item, and only
        // while Unit Price is empty or still a filled-in one: what the
        // customer last paid for it, else (never ordered) the SKU's price in
        // their price list, as New Order fills it.
        fillFrom(row) {
            const c = row.check
            if (!c || c.ordered == null) return
            const it = c.ordered ? c.item : null
            if (it && !text(row.description) && it.description) row.description = it.description
            if (it && !text(row.quantity)) row.quantity = '1'
            const key = identity(row)
            if (row.pricedFor !== key) {
                row.pricedFor = key
                if (this.priceFree(row)) {
                    const last = it && Number(it.lastPrice) > 0 ? Number(it.lastPrice) : null
                    const list = last == null && Number(c.listPrice) > 0 ? Number(c.listPrice) : null
                    if (last != null || list != null) {
                        row.unitPrice = (last != null ? last : list).toFixed(2)
                        row.autoPrice = row.unitPrice
                        row.autoFrom = last != null ? 'What the customer last paid for it' : `${(this.priceList && this.priceList.label) || 'Price list'} price`
                    } else if (this.isAutoPrice(row)) {
                        // the price of the item this line named before
                        row.unitPrice = ''
                        row.autoPrice = null
                        row.autoFrom = ''
                    }
                }
            }
            // the same item, now read with its description
            row.checkKey = key
        },
        // The SKU box searches the Zoho products — the same search, and the
        // same suggestion, as New Order's.
        async fetchSku(query, cb) {
            const q = text(query)
            if (!q) { cb([]); return }
            try {
                const res = await searchProducts(q)
                if (!res || !res.success) { cb([]); return }
                cb((Array.isArray(res.data) ? res.data : []).map(p => ({
                    // Zoho Commerce sends names HTML-encoded (13&quot; → 13")
                    name: this.decodeEntities(p.name || p.product_name || p.title || ''),
                    imgUrl: this.productImage(p),
                    sku: p.sku ||
                        (Array.isArray(p.skus) && p.skus[0] && p.skus[0].sku) ||
                        (p.variants && p.variants[0] && p.variants[0].sku) ||
                        ''
                })))
            } catch (e) { cb([]) }
        },
        // the product's first image on the store, 100×100
        productImage(p) {
            const BASE = 'https://www.imobilestore.com.au'
            const abs = (path) => !path ? '' : /^https?:\/\//i.test(path) ? path : BASE + (path.startsWith('/') ? '' : '/') + path
            const d = Array.isArray(p.documents) && p.documents[0]
            if (d && d.file_name && d.document_id) return `${BASE}/product-images/${d.file_name}/${d.document_id}/100x100`
            const i = Array.isArray(p.images) && p.images[0]
            if (i) return abs(i.image_url || i.url || i.path || i.image_path || '')
            return abs(p.image_url || p.image || p.image_path || '')
        },
        decodeEntities(str) {
            if (!str) return ''
            const el = document.createElement('textarea')
            el.innerHTML = String(str)
            return el.value
        },
        // Typing in the SKU box: search words, or a SKU typed by hand. The
        // line is checked all the same (a SKU the customer ordered names
        // itself), but its label and its errors wait until a product is
        // picked or the box is left.
        onSkuInput(row) {
            row.searching = true
            this.queueCheck()
        },
        // A product picked in the SKU box fills the SKU and the description;
        // the check then says whether the customer ordered it, and its price.
        onPickProduct(row, item) {
            row.searching = false
            row.imbSku = (item && item.sku) || ''
            if (item && item.name) row.description = item.name
            if (item && !item.sku) this.$message.warning('That product has no SKU in Zoho — only the description was filled in.')
            if (!text(row.quantity)) row.quantity = '1'
            this.runCheck()
        },
        add(focus) {
            this.rows.push(newRow(this.form.discountPercent))
            if (focus) {
                this.$nextTick(() => {
                    const t = this.$refs.table
                    const inputs = t && t.$el ? t.$el.querySelectorAll('.cn-desc textarea') : []
                    if (inputs.length) inputs[inputs.length - 1].focus()
                })
            }
        },
        remove(index) {
            this.rows.splice(index, 1)
            if (!this.rows.length) this.rows.push(newRow(this.form.discountPercent))
        },
        onPriceEnter(i) {
            if (i === this.rows.length - 1) this.add(true)
            else {
                // the empty line under it starts at its description; else the next price
                this.$nextTick(() => {
                    const t = this.$refs.table
                    const sel = rowBlank(this.rows[i + 1]) ? '.cn-desc textarea' : '.cn-price input'
                    const el = t && t.$el ? t.$el.querySelectorAll(sel)[i + 1] : null
                    if (el) el.focus()
                })
            }
        },
        async save() {
            if (!this.canSave) return
            // An item the customer never ordered is saved like any other: the
            // server works the label out again and keeps it on the line.
            this.saving = true
            try {
                const f = this.form
                const r = await createInflowCreditNote({
                    customerName: String(f.customerName).trim(), vendor: String(f.vendor).trim(),
                    invoiceDate: f.invoiceDate, customNumber: f.customNumber, remark: String(f.remark || '').trim(),
                    includeTax: !!f.includeTax,
                    // sent always ('' typed = none): the box already holds the customer's
                    discountPercent: discNum(f.discountPercent),
                    lineItems: linesPayload(this.rows).map(l => ({ imbSku: l.imbSku, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount }))
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$emit('created', r)
                this.$emit('update:visible', false)
            } catch (e) {
                // a refused save is reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error((e && e.message) || 'Failed to create the credit note')
            } finally {
                this.saving = false
            }
        }
    }
}
</script>

<style lang="scss" scoped>
.cn-grid { display: grid; grid-template-columns: repeat(4, 1fr); column-gap: 14px; }
.cn-span2 { grid-column: span 2; }
.cn-form ::v-deep .el-form-item { margin-bottom: 10px; }
.cn-remark ::v-deep .el-textarea__inner { font-family: inherit; font-size: 13px; line-height: 1.5; color: #303133; }
.cn-remark ::v-deep .el-textarea__inner:focus { border-color: #409EFF; }
.cn-form ::v-deep .el-form-item__label { padding-bottom: 2px; line-height: 20px; }
.cn-full { width: 100%; }
.cn-lbl-note { margin-left: 6px; font-size: 11px; font-weight: normal; color: #a8abb2; }
.cn-no ::v-deep .el-input__inner { color: #606266; background: #f5f7fa; font-family: Menlo, Consolas, monospace; cursor: default; }
.cn-no-auto { font-size: 11px; color: #909399; padding-right: 4px; }
.cn-head { display: flex; align-items: center; gap: 10px; margin: 0 0 6px; }
.cn-title { font-size: 13px; font-weight: 600; color: #303133; }
.cn-meta { font-size: 12px; color: #909399; b { color: #606266; } }
.cn-dim { color: #909399; }
.cn-table {
    width: 100%;
    ::v-deep .el-table__cell { padding: 3px 0; vertical-align: top; }
    ::v-deep .el-input__inner { border-color: transparent; background: transparent; padding: 0 6px; }
    ::v-deep .el-input__inner:hover { border-color: #dcdfe6; }
    ::v-deep .el-input__inner:focus { border-color: #409EFF; background: #fff; }
    ::v-deep .el-input.is-disabled .el-input__inner { color: #c0c4cc; border-color: transparent; cursor: not-allowed; }
    ::v-deep .cn-row-bad > td { background: #fef0f0 !important; }
    ::v-deep .cn-row-never > td { background: #fff7f5 !important; }
    ::v-deep td .cell { line-height: 28px; }
}
.cn-mono ::v-deep .el-input__inner { font-family: Menlo, Consolas, monospace; font-size: 12px; }
.cn-num ::v-deep .el-input__inner { text-align: right; }
.cn-auto ::v-deep .el-input__inner { color: #409EFF; }
.cn-table .cn-bad ::v-deep .el-input__inner { border-color: #f56c6c; background: #fff; }
.cn-err { font-size: 11px; color: #f56c6c; line-height: 1.3; padding: 0 6px 3px; }
.cn-never { padding: 0 6px 4px; line-height: 20px; }
.cn-never-tag { font-weight: 600; i { margin-right: 3px; } }
.cn-was { padding: 0 6px 3px; font-size: 11px; line-height: 1.35; color: #909399; i { color: #67c23a; margin-right: 2px; } }
.cn-del { color: #c0c4cc; padding: 0; &:hover { color: #f56c6c; } }
.cn-add {
    padding: 7px 10px; margin-top: -1px;
    border: 1px dashed #dcdfe6; border-radius: 0 0 4px 4px;
    font-size: 12px; color: #409EFF; cursor: pointer;
    &:hover { background: #f5f9ff; border-color: #409EFF; }
    i { margin-right: 4px; }
    .cn-dim { margin-left: 4px; }
}
.cn-foot { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 12px; }
.cn-foot-left { flex: 1; min-width: 0; padding-top: 3px; font-size: 13px; }
.cn-checking { font-size: 12px; color: #909399; i { margin-right: 4px; } }
.cn-totals { display: flex; flex-direction: column; align-items: flex-end; }
.cn-tot-row {
    display: flex; align-items: center; justify-content: space-between;
    width: 300px; padding: 3px 0; font-size: 13px; color: #606266;
}
.cn-disc { display: inline-flex; align-items: center; }
.cn-disc-amt { color: #F56C6C; margin-right: 10px; }
.cn-desc ::v-deep .el-textarea__inner { padding: 4px 8px; font-size: 12px; line-height: 18px; min-height: 28px !important; font-family: inherit; }
.cn-disc-input { width: 92px; }
.cn-disc-input ::v-deep .el-input__inner { text-align: right; }
.cn-disc-input ::v-deep .el-input-group__append { padding: 0 8px; }
.cn-disc-bad ::v-deep .el-input__inner { border-color: #F56C6C; }
.cn-gst ::v-deep .el-checkbox__label { font-size: 13px; color: #606266; padding-left: 6px; }
.cn-grand { margin-top: 4px; padding-top: 7px; border-top: 1px solid #ebeef5; font-size: 15px; font-weight: 600; color: #303133; }
.cn-note { margin-right: 12px; font-size: 12px; color: #909399; }
</style>

<!-- The Zoho product suggestions are drawn outside the dialog — the same look
     as New Order's (.io-sku-suggestions in salesOrders.vue, which is only
     loaded once that page was opened). -->
<style lang="scss">
.cn-sku-suggestions { min-width: 460px !important; width: auto !important; }
.cn-sku-suggestions li { line-height: normal !important; padding: 6px 14px !important; }
.cn-sku-suggestions .sku-suggestion { display: flex; align-items: center; gap: 10px; padding: 4px 0; min-width: 0; }
.cn-sku-suggestions .sku-suggestion-img {
    width: 40px; height: 40px; flex-shrink: 0; border-radius: 4px;
    object-fit: cover; background: #f5f7fa; border: 1px solid #ebeef5;
}
.cn-sku-suggestions .sku-suggestion-img-ph { display: flex; align-items: center; justify-content: center; color: #c0c4cc; font-size: 18px; }
.cn-sku-suggestions .sku-suggestion-info { flex: 1; min-width: 0; overflow: hidden; line-height: 1.4; }
.cn-sku-suggestions .sku-suggestion-name {
    font-weight: 500; font-size: 13px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cn-sku-suggestions .sku-suggestion-sku { color: #909399; font-size: 12px; }
</style>
