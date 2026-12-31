<template>
    <!-- Edit a dashboard-made sales order until it has a payment (user ask
         2026-12-30): add / remove lines, change quantities and prices. The
         order's dispatch record follows. A quantity can't go under what is
         already dispatched, and a line with a dispatch can't be removed or
         become another item. -->
    <!-- Its own window again (user 2026-12-31, after a short try at editing
         straight in the order window). -->
    <el-dialog :title="(matchDispatched ? 'Update order to what was dispatched — ' : 'Edit order — ') + (order ? order.invoiceNumber : '')" :visible="visible" width="1120px" top="5vh"
        append-to-body :close-on-click-modal="false" @open="reset" @opened="fitBoxes" @update:visible="v => $emit('update:visible', v)">
        <div v-if="order">
            <div class="eo-head">
                <span class="eo-title">Line items</span>
                <span class="eo-meta"><b>{{ liveRows.length }}</b> line{{ liveRows.length === 1 ? '' : 's' }} ·
                    <b>{{ units.toLocaleString() }}</b> unit{{ units === 1 ? '' : 's' }}</span>
            </div>
            <el-table ref="table" :data="rows" size="mini" border :max-height="430" class="eo-table" :row-class-name="rowClass">
                <el-table-column type="index" width="40" align="center" />
                <el-table-column label="Barcode" width="128">
                    <template slot-scope="s">
                        <el-input v-model="s.row.sku" size="mini" placeholder="optional" class="eo-mono" :disabled="s.row.dispatched > 0"
                            :title="s.row.dispatched > 0 ? lockedTitle(s.row) : ''" />
                    </template>
                </el-table-column>
                <el-table-column label="SKU" width="148">
                    <template slot-scope="s">
                        <el-autocomplete v-model="s.row.imbSku" size="mini" value-key="sku" class="eo-mono eo-full"
                            :fetch-suggestions="fetchSku" :debounce="400" :trigger-on-focus="false"
                            popper-class="io-sku-suggestions" placeholder="optional" :disabled="s.row.dispatched > 0"
                            :title="s.row.dispatched > 0 ? lockedTitle(s.row) : ''"
                            @select="onPick(s.row, $event)">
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
                <el-table-column label="Description" min-width="230">
                    <template slot-scope="s">
                        <el-input v-model="s.row.description" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" resize="none" placeholder="Item description" class="eo-desc"
                            :class="{ 'eo-bad': !blank(s.row) && !hasName(s.row) }" />
                        <div v-if="err(s.row)" class="eo-err">{{ err(s.row) }}</div>
                    </template>
                </el-table-column>
                <el-table-column label="Qty" width="110" align="center">
                    <template slot-scope="s">
                        <!-- − stops at what is already dispatched -->
                        <qty-stepper v-model="s.row.quantity" class="eo-num" :min="floor(s.row)" :bad="qtyBad(s.row)" />
                        <div v-if="state(s.row) === 'changed' && num(s.row.quantity) !== s.row.from.quantity" class="eo-was">was {{ s.row.from.quantity }}</div>
                    </template>
                </el-table-column>
                <el-table-column v-if="hasDispatch" label="Dispatched" width="92" align="right">
                    <template slot-scope="s">
                        <span :class="s.row.dispatched > 0 ? 'eo-disp' : 'eo-dim'">{{ s.row.dispatched }}</span>
                    </template>
                </el-table-column>
                <el-table-column label="Unit Price" width="104" align="right">
                    <template slot-scope="s">
                        <el-input v-model="s.row.unitPrice" size="mini" inputmode="decimal" placeholder="0.00" class="eo-num eo-price"
                            :class="{ 'eo-bad': priceBad(s.row), 'eo-auto': isListPrice(s.row) }"
                            @focus="$event.target.select()" @keyup.enter.native="onPriceEnter(s.$index)" />
                        <div v-if="state(s.row) === 'changed' && price(s.row) !== s.row.from.unitPrice" class="eo-was">was {{ money(s.row.from.unitPrice) }}</div>
                    </template>
                </el-table-column>
                <el-table-column label="Disc %" width="76" align="right">
                    <template slot-scope="s">
                        <el-input v-model="s.row.discount" size="mini" inputmode="decimal" placeholder="0" class="eo-num eo-linedisc"
                            :class="{ 'eo-bad': discBad(s.row.discount) }" @focus="$event.target.select()" />
                    </template>
                </el-table-column>
                <el-table-column label="Sub total" width="104" align="right">
                    <template slot-scope="s"><span :class="{ 'eo-dim': blank(s.row) }">{{ money(net(s.row)) }}</span></template>
                </el-table-column>
                <el-table-column width="42" align="center">
                    <template slot-scope="s">
                        <el-tooltip v-if="s.row.dispatched > 0" placement="left"
                            :content="s.row.dispatched + ' dispatched — this line can\'t be removed'">
                            <i class="el-icon-lock eo-lock" />
                        </el-tooltip>
                        <el-button v-else type="text" size="mini" icon="el-icon-delete" class="eo-del" title="Remove line" @click="remove(s.$index)" />
                    </template>
                </el-table-column>
            </el-table>
            <div class="eo-add" @click="add(true)">
                <i class="el-icon-plus" /> Add line
            </div>
            <div v-if="removed.length" class="eo-removed">
                <i class="el-icon-delete" /> {{ removed.length }} line{{ removed.length === 1 ? '' : 's' }} removed:
                {{ removedNames }}
                <el-link type="primary" :underline="false" class="eo-undo" @click="undoRemove">Put {{ removed.length === 1 ? 'it' : 'them' }} back</el-link>
            </div>

            <div class="eo-foot">
                <!-- the order's payment terms (user 2026-12-31: changed here, not in the order window) -->
                <div class="eo-foot-left">
                    <span class="eo-terms-label">Payment terms</span>
                    <el-select v-model="terms" size="mini" clearable placeholder="No payment terms" class="eo-terms">
                        <el-option v-for="d in termDays" :key="d" :label="d + ' days'" :value="d" />
                    </el-select>
                </div>
                <div class="eo-totals">
                    <!-- one rate for every line; each line's own is in its Disc % box -->
                    <div class="eo-tot-row">
                        <span>Discount</span>
                        <span class="eo-ship">
                            <span v-if="totals.discountAmount" class="eo-disc-amt">−{{ money(totals.discountAmount) }}</span>
                            <el-input v-model="allRate" size="mini" class="eo-disc-input" :class="{ 'eo-ship-bad': discWrong }"
                                :placeholder="mixed ? 'Mixed' : '0'" title="Sets this rate on every line" @focus="$event.target.select()">
                                <template slot="append">%</template>
                            </el-input>
                        </span>
                    </div>
                    <div class="eo-tot-row"><span>Subtotal</span><span><span v-if="totals.subtotal !== was.subtotal" class="eo-tot-was">{{ money(was.subtotal) }}</span>{{ money(totals.subtotal) }}</span></div>
                    <!-- shipping cost, ex GST like the prices (2026-12-31) -->
                    <div class="eo-tot-row">
                        <span>Shipping</span>
                        <span class="eo-ship">
                            <span v-if="totals.shippingCost !== was.shippingCost" class="eo-tot-was">{{ money(was.shippingCost) }}</span>
                            <el-input v-model="shipping" size="mini" class="eo-ship-input" :class="{ 'eo-ship-bad': shipWrong }"
                                placeholder="0.00" @focus="$event.target.select()">
                                <template slot="prepend">$</template>
                            </el-input>
                        </span>
                    </div>
                    <div class="eo-tot-row">
                        <el-checkbox v-model="includeTax" class="eo-gst">GST (10%)</el-checkbox>
                        <span :class="{ 'eo-dim': !includeTax }"><span v-if="totals.tax !== was.tax" class="eo-tot-was">{{ money(was.tax) }}</span>{{ money(totals.tax) }}</span>
                    </div>
                    <div class="eo-tot-row eo-grand"><span>Total</span><span><span v-if="totals.totalAmount !== was.totalAmount" class="eo-tot-was">{{ money(was.totalAmount) }}</span>{{ money(totals.totalAmount) }}</span></div>
                </div>
            </div>
        </div>
        <span slot="footer">
            <span class="eo-note">{{ changeNote }}</span>
            <el-button size="small" @click="$emit('update:visible', false)">Cancel</el-button>
            <el-button size="small" type="primary" :loading="saving" :disabled="!canSave" @click="save">
                Save order
            </el-button>
        </span>
    </el-dialog>
</template>

<script>
import { updateInflowOrderLines, updateInflowPaymentTerms, getInflowCustomerPrices } from '@/api/inflow'
import { editRow, rowBlank, rowHasName, rowError, rowState, rowSub, rowNet, commonRate, ratesMixed, setAllRates, rowPrice, qtyBad, priceBad, lineNum, round2, linesPayload, totalsOf, shipNum, shipBad, shipText, discNum, discBad, discText, qtyFloor, PAYMENT_TERM_DAYS } from '@/utils/inflowOrderLines'
import QtyStepper from './QtyStepper'

export default {
    name: 'InflowEditOrderDialog',
    components: { QtyStepper },
    props: {
        visible: { type: Boolean, default: false },
        // Open with the order already brought to what was dispatched (user
        // 2026-12-31): each line at its dispatched quantity, lines with
        // nothing dispatched taken off, the items picked that are not on
        // the order (extras: [{ sku, name, qty }]) added. Nothing is saved
        // until Save order.
        matchDispatched: { type: Boolean, default: false },
        extras: { type: Array, default: () => [] },
        // the order as GET /inflow/salesorders/:id gives it (lines with lineKey + dispatchedQty)
        order: { type: Object, default: null },
        // Zoho product search for the SKU column: (query, callback)
        fetchSku: { type: Function, default: (q, cb) => cb([]) }
    },
    data() {
        return {
            rows: [], removed: [], includeTax: true, taxWas: true, shipping: '', discount: '', saving: false,
            termDays: PAYMENT_TERM_DAYS, terms: '', termsWas: ''
        }
    },
    watch: {
        // a line filled in gets an empty one under it, ready to type (user 2026-12-31)
        needsLine(v) { if (v && this.visible) this.rows.push(this.blankRow()) }
    },
    computed: {
        needsLine() { return !this.rows.length || !rowBlank(this.rows[this.rows.length - 1]) },
        hasDispatch() { return !!(this.order && (this.order.dispatchLinked || this.order.dispatchVia === 'pick')) },
        liveRows() { return this.rows.filter(r => !rowBlank(r)) },
        units() { return this.liveRows.reduce((s, r) => s + lineNum(r.quantity), 0) },
        totals() { return totalsOf(this.rows, this.includeTax, this.shipping) },
        // the one box that sets a rate on every line
        allRate: {
            get() { return commonRate(this.rows) },
            set(v) { this.discount = v; setAllRates(this.rows, v) }
        },
        mixed() { return ratesMixed(this.rows) },
        discWrong() { return this.rows.some(r => !rowBlank(r) && discBad(r.discount)) },
        discChanged() { return this.rows.some(r => !rowBlank(r) && r.from && discNum(r.discount) !== (r.from.discount || 0)) },
        was() {
            const o = this.order || {}
            return { subtotal: round2(o.subtotal || 0), shippingCost: shipNum(o.shippingCost), tax: round2(o.tax || 0), totalAmount: round2(o.totalAmount || 0) }
        },
        shipWrong() { return shipBad(this.shipping) },
        shipChanged() { return this.totals.shippingCost !== this.was.shippingCost },
        badRows() { return this.rows.filter(r => rowError(r)).length },
        added() { return this.liveRows.filter(r => !r.from).length },
        changedRows() { return this.liveRows.filter(r => rowState(r) === 'changed').length },
        termsChanged() { return (this.terms || '') !== this.termsWas },
        // something of the lines / totals changed (the payment terms are saved on their own)
        linesDirty() {
            return !!(this.added || this.changedRows || this.removed.length || this.includeTax !== this.taxWas || this.shipChanged || this.discChanged)
        },
        dirty() { return this.linesDirty || this.termsChanged },
        canSave() { return !!this.order && !this.saving && this.liveRows.length > 0 && !this.badRows && !this.shipWrong && !this.discWrong && this.dirty },
        changeNote() {
            if (this.badRows) return `${this.badRows} line${this.badRows === 1 ? ' needs' : 's need'} fixing`
            const bits = []
            if (this.added) bits.push(`${this.added} added`)
            if (this.changedRows) bits.push(`${this.changedRows} changed`)
            if (this.removed.length) bits.push(`${this.removed.length} removed`)
            if (this.shipChanged) bits.push('shipping changed')
            if (this.discChanged) bits.push('discount changed')
            if (this.termsChanged) bits.push('payment terms changed')
            return bits.length ? bits.join(' · ') : 'No changes yet'
        },
        removedNames() {
            const names = this.removed.map(r => r.from.description || r.from.imbSku || r.from.sku || 'a line')
            return names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '')
        }
    },
    methods: {
        reset() {
            const o = this.order || {}
            // the order's lines, and an empty one under them ready to type
            // a new line starts with the rate the order's lines share
            this.discount = discText(o.discountPercent)
            this.rows = (o.lineItems || []).map(li => editRow(li)).concat([this.blankRow()])
            this.removed = []
            // GST as the order has it; nothing priced yet → on, like New Order
            this.shipping = shipText(o.shippingCost)
            this.includeTax = this.taxWas = Number(o.tax) !== 0 || !(Number(o.subtotal) + shipNum(o.shippingCost))
            this.saving = false
            this.terms = this.termsWas = PAYMENT_TERM_DAYS.indexOf(Number(o.paymentTermDays)) !== -1 ? Number(o.paymentTermDays) : ''
            if (this.matchDispatched) this.applyDispatched()
            this.$nextTick(() => this.fitBoxes())
        },
        applyDispatched() {
            const keep = []
            for (const r of this.rows) {
                if (!r.from) continue
                if (r.dispatched > 0) { r.quantity = String(r.dispatched); keep.push(r) } else this.removed.push(r)
            }
            const added = (this.extras || []).filter(x => x && Number(x.qty) > 0).map(x =>
                Object.assign(editRow(), { imbSku: x.sku || '', description: x.name || '', quantity: String(Number(x.qty)), discount: this.discount || '' }))
            this.rows = keep.concat(added, [this.blankRow()])
            this.priceAdded(added)
        },
        // the added items at the customer's price-list price, where there is one
        async priceAdded(rows) {
            const name = String((this.order && this.order.customerName) || '').trim()
            const skus = [...new Set(rows.map(r => r.imbSku).filter(Boolean))]
            if (!name || !skus.length) return
            try {
                const r = await getInflowCustomerPrices(name, skus)
                if (!r || !r.priceList || !r.prices) return
                for (const row of rows) {
                    const p = r.prices[row.imbSku]
                    if (p != null && !String(row.unitPrice || '').trim()) { row.unitPrice = Number(p).toFixed(2); row.autoPrice = row.unitPrice }
                }
            } catch (e) { /* no price list price: it is typed */ }
        },
        // The description boxes size themselves to their text at the width
        // they have at that moment: measured again once the window is open.
        fitBoxes() {
            const t = this.$refs.table
            if (!t || !t.$el || !t.$el.offsetWidth) return
            t.$el.querySelectorAll('.eo-desc').forEach(el => { const vm = el.__vue__; if (vm && vm.resizeTextarea) vm.resizeTextarea() })
        },
        blank: rowBlank, hasName: rowHasName, err: rowError, state: rowState, sub: rowSub, net: rowNet, price: rowPrice, discBad,
        // an empty line, at the rate last set for all lines
        blankRow() { return Object.assign(editRow(), { discount: this.discount || '' }) },
        qtyBad, priceBad, num: lineNum, floor: qtyFloor,
        money(v) {
            const n = Number(v)
            if (!isFinite(n)) return '—'
            return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        },
        lockedTitle(r) { return `${r.dispatched} already dispatched — the item of this line can't change` },
        rowClass({ row }) {
            if (rowError(row)) return 'eo-row-bad'
            const s = rowState(row)
            return s === 'new' ? 'eo-row-new' : s === 'changed' ? 'eo-row-changed' : ''
        },
        isListPrice(r) { return r.autoPrice != null && String(r.unitPrice).trim() === r.autoPrice },
        add(focus) {
            this.rows.push(this.blankRow())
            if (focus) {
                this.$nextTick(() => {
                    const t = this.$refs.table
                    const inputs = t && t.$el ? t.$el.querySelectorAll('.eo-desc textarea') : []
                    if (inputs.length) inputs[inputs.length - 1].focus()
                })
            }
        },
        remove(index) {
            const r = this.rows[index]
            if (!r || r.dispatched > 0) return
            this.rows.splice(index, 1)
            if (r.from) this.removed.push(r)
            if (!this.rows.length) this.rows.push(this.blankRow())
        },
        undoRemove() {
            // back as they were on the order, at the end of the list
            this.rows = this.rows.filter(r => !rowBlank(r)).concat(this.removed.map(r => editRow({
                lineKey: r.key, ...r.from, dispatchedQty: r.dispatched
            })))
            this.removed = []
        },
        focusPrice(i) {
            if (i < 0) return
            const t = this.$refs.table
            const el = t && t.$el ? t.$el.querySelectorAll('.eo-price input')[i] : null
            if (el) el.focus()
        },
        // Enter: the next line's price; on the last line, a new line
        onPriceEnter(i) {
            if (i === this.rows.length - 1) this.add(true)
            else if (rowBlank(this.rows[i + 1])) {
                // the empty line under it: start at its description
                this.$nextTick(() => {
                    const t = this.$refs.table
                    const el = t && t.$el ? t.$el.querySelectorAll('.eo-desc textarea')[i + 1] : null
                    if (el) el.focus()
                })
            } else this.focusPrice(i + 1)
        },
        // A product picked in the SKU column fills the SKU and the description;
        // a line with no price yet takes the customer's price-list price.
        async onPick(row, item) {
            row.imbSku = (item && item.sku) || ''
            if (item && item.name) row.description = item.name
            if (!item || !item.sku) {
                this.$message.warning('That product has no SKU in Zoho — only the description was filled in.')
                return
            }
            const name = String((this.order && this.order.customerName) || '').trim()
            if (!name || String(row.unitPrice || '').trim()) return
            try {
                const r = await getInflowCustomerPrices(name, [row.imbSku])
                const p = r && r.priceList && r.prices ? r.prices[row.imbSku] : null
                if (p != null && !String(row.unitPrice || '').trim()) {
                    row.unitPrice = Number(p).toFixed(2)
                    row.autoPrice = row.unitPrice
                }
            } catch (e) { /* no price list price: it is typed */ }
        },
        async save() {
            const o = this.order
            if (!o || !this.canSave) return
            this.saving = true
            try {
                // the terms first: they don't touch the order's change stamp
                if (this.termsChanged) {
                    const t = await updateInflowPaymentTerms(o._id, this.terms || '')
                    if (!t || t.success === false) throw new Error((t && t.message) || 'Failed')
                    this.termsWas = this.terms || ''
                    if (!this.linesDirty) {
                        this.$emit('saved', { termsOnly: true, paymentTermDays: t.paymentTermDays || null })
                        this.$emit('update:visible', false)
                        return
                    }
                }
                const r = await updateInflowOrderLines(o._id, {
                    updatedAt: o.updatedAt,
                    lines: linesPayload(this.rows),
                    includeTax: this.includeTax,
                    shippingCost: this.totals.shippingCost,
                    discountPercent: this.totals.discountPercent,
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$emit('saved', r)
                this.$emit('update:visible', false)
            } catch (e) {
                // a refused save is reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error((e && e.message) || 'Failed to save the order')
            } finally {
                this.saving = false
            }
        }
    }
}
</script>

<style lang="scss" scoped>
.eo-save { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 10px; }
.eo-head { display: flex; align-items: center; gap: 10px; margin: 0 0 6px; }
.eo-title { font-size: 13px; font-weight: 600; color: #303133; }
.eo-meta { font-size: 12px; color: #909399; b { color: #606266; } }
.eo-full { width: 100%; }
.eo-dim { color: #909399; }
.eo-disp { color: #67c23a; font-weight: 600; }
.eo-table {
    width: 100%;
    ::v-deep .el-table__cell { padding: 3px 0; }
    ::v-deep .el-input__inner { border-color: transparent; background: transparent; padding: 0 6px; }
    ::v-deep .el-input__inner:hover { border-color: #dcdfe6; }
    ::v-deep .el-input__inner:focus { border-color: #409EFF; background: #fff; }
    ::v-deep .el-input.is-disabled .el-input__inner { color: #909399; border-color: transparent; cursor: not-allowed; }
    ::v-deep .eo-row-changed > td { background: #fdf6ec !important; }
    ::v-deep .eo-row-new > td { background: #f0f9eb !important; }
    ::v-deep .eo-row-bad > td { background: #fef0f0 !important; }
}
.eo-mono ::v-deep .el-input__inner { font-family: Menlo, Consolas, monospace; font-size: 12px; }
.eo-num ::v-deep .el-input__inner { text-align: right; }
.eo-auto ::v-deep .el-input__inner { color: #409EFF; }
.eo-table .eo-bad ::v-deep .el-input__inner { border-color: #f56c6c; background: #fff; }
.eo-err { font-size: 11px; color: #f56c6c; line-height: 1.3; padding: 0 6px 2px; }
.eo-was { font-size: 11px; color: #909399; text-decoration: line-through; padding-right: 6px; line-height: 1.2; }
.eo-del { color: #c0c4cc; padding: 0; &:hover { color: #f56c6c; } }
.eo-lock { color: #c0c4cc; cursor: help; }
.eo-add {
    padding: 7px 10px; margin-top: -1px;
    border: 1px dashed #dcdfe6; border-radius: 0 0 4px 4px;
    font-size: 12px; color: #409EFF; cursor: pointer;
    &:hover { background: #f5f9ff; border-color: #409EFF; }
    i { margin-right: 4px; }
    .eo-dim { margin-left: 4px; }
}
.eo-removed { margin-top: 8px; font-size: 12px; color: #e6a23c; i { margin-right: 4px; } }
.eo-undo { margin-left: 8px; font-size: 12px; vertical-align: baseline; }
.eo-foot { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 12px; }
.eo-foot-left { flex: 1; min-width: 0; font-size: 13px; color: #606266; }
.eo-terms-label { margin-right: 10px; }
.eo-terms { width: 170px; }
.eo-hint { margin-top: 6px; font-size: 12px; color: #909399; }
.eo-totals { display: flex; flex-direction: column; align-items: flex-end; }
.eo-tot-row {
    display: flex; align-items: center; justify-content: space-between;
    width: 300px; padding: 3px 0; font-size: 13px; color: #606266;
}
.eo-ship { display: inline-flex; align-items: center; }
.eo-ship-input { width: 124px; }
.eo-desc ::v-deep .el-textarea__inner { padding: 4px 8px; font-size: 12px; line-height: 18px; min-height: 28px !important; font-family: inherit; }
.eo-disc-input { width: 92px; }
.eo-disc-input ::v-deep .el-input__inner { text-align: right; }
.eo-disc-input ::v-deep .el-input__inner:focus { border-color: #409EFF; }
.eo-disc-input ::v-deep .el-input-group__append { padding: 0 8px; }
.eo-disc-amt { color: #F56C6C; margin-right: 10px; }
.eo-ship-input ::v-deep .el-input__inner { text-align: right; }
.eo-ship-input ::v-deep .el-input__inner:focus { border-color: #409EFF; }
.eo-ship-input ::v-deep .el-input-group__prepend { padding: 0 8px; }
.eo-ship-bad ::v-deep .el-input__inner { border-color: #F56C6C; }
.eo-tot-was { color: #c0c4cc; text-decoration: line-through; margin-right: 8px; font-weight: normal; font-size: 12px; }
.eo-gst ::v-deep .el-checkbox__label { font-size: 13px; color: #606266; padding-left: 6px; }
.eo-grand { margin-top: 4px; padding-top: 7px; border-top: 1px solid #ebeef5; font-size: 15px; font-weight: 600; color: #303133; }
.eo-note { margin-right: 12px; font-size: 12px; color: #909399; }
</style>
