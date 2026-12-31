<template>
    <!-- New customer from Sales Orders → New Order (user ask 2026-12-29): the
         same details as InFlow → Customer's New Customer, saved the same way
         (POST /inflow/customers). The order's own dialog stays open behind. -->
    <el-dialog title="New Customer" :visible="visible" width="580px" top="8vh" append-to-body
        :close-on-click-modal="false" @open="reset" @update:visible="v => $emit('update:visible', v)">
        <el-form :model="form" label-width="116px" size="small" class="nc-form" @submit.native.prevent>
            <el-form-item label="Name" required>
                <el-input ref="name" v-model="form.name" maxlength="200" placeholder="Customer name" @keyup.enter.native="save" />
            </el-form-item>
            <el-form-item label="Phone">
                <el-input v-model="form.phone" maxlength="60" placeholder="Phone number" />
            </el-form-item>
            <el-form-item label="Email">
                <el-input v-model="form.email" maxlength="200" placeholder="name@example.com" />
            </el-form-item>
            <el-form-item label="Price List">
                <el-select v-model="form.priceList" clearable placeholder="No price list" class="nc-pl">
                    <el-option v-for="p in priceLists" :key="p.key" :label="p.label" :value="p.key" />
                </el-select>
                <div class="nc-hint">One of the Zoho Inventory price lists. It fills a line's Unit Price in the order (ex GST).</div>
            </el-form-item>
            <el-form-item label="Payment Terms">
                <el-select v-model="form.paymentTermDays" clearable placeholder="No payment terms" class="nc-pl">
                    <el-option v-for="d in termDays" :key="d" :label="d + ' days'" :value="d" />
                </el-select>
            </el-form-item>
            <el-form-item label="Discount">
                <el-input v-model="form.discountPercent" maxlength="6" placeholder="0" class="nc-disc"><template slot="append">%</template></el-input>
            </el-form-item>
            <el-form-item label="Default Company">
                <el-select v-model="form.defaultVendor" clearable filterable class="nc-full"
                    :placeholder="generalVendor ? generalVendor + ' (default)' : 'No default company'">
                    <el-option v-for="v in vendorOptions" :key="v" :label="v" :value="v" />
                </el-select>
                <div class="nc-hint">The company New Order starts with for this customer. Left blank, it is {{ generalVendor ? 'the default company, ' + generalVendor : 'the company marked Default on InFlow → Company' }}.</div>
            </el-form-item>
            <el-form-item label="Address">
                <el-input v-model="form.address" type="textarea" :rows="2" maxlength="500" placeholder="Address" />
            </el-form-item>
            <el-form-item label="Remark">
                <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="2000" placeholder="Notes about this customer" />
            </el-form-item>
        </el-form>
        <span slot="footer">
            <el-button size="small" @click="$emit('update:visible', false)">Cancel</el-button>
            <el-button type="primary" size="small" :loading="saving" @click="save">Add Customer</el-button>
        </span>
    </el-dialog>
</template>

<script>
import { createInflowCustomer } from '@/api/inflow'
import { PAYMENT_TERM_DAYS, discNum, discBad } from '@/utils/inflowOrderLines'

// The four Zoho Inventory price lists (the backend's CUSTOMER_PRICE_LISTS).
const PRICE_LISTS = [
    { key: 'platinum', label: 'Platinum' },
    { key: 'vip', label: 'VIP' },
    { key: 'svip', label: 'SVIP' },
    { key: 'wholesale', label: 'Wholesale' }
]
const BLANK = { name: '', phone: '', email: '', address: '', remark: '', priceList: '', defaultVendor: '', paymentTermDays: '', discountPercent: '' }

export default {
    name: 'InflowNewCustomerDialog',
    props: {
        visible: { type: Boolean, default: false },
        // a name already typed in the order's Customer box
        name: { type: String, default: '' },
        vendorOptions: { type: Array, default: () => [] },
        // the vendor a customer without its own gets
        generalVendor: { type: String, default: '' }
    },
    data() {
        return { priceLists: PRICE_LISTS, termDays: PAYMENT_TERM_DAYS, form: { ...BLANK }, saving: false }
    },
    methods: {
        reset() {
            this.form = { ...BLANK, name: this.name || '' }
            this.saving = false
            this.$nextTick(() => { if (this.$refs.name) this.$refs.name.focus() })
        },
        async save() {
            if (this.saving) return
            const f = this.form
            if (discBad(f.discountPercent)) { this.$message.warning('The discount is a percentage from 0 to 100.'); return }
            const data = {
                name: String(f.name || '').replace(/\s+/g, ' ').trim(),
                phone: String(f.phone || '').trim(),
                email: String(f.email || '').trim(),
                address: String(f.address || '').trim(),
                remark: String(f.remark || '').trim(),
                priceList: f.priceList || '',
                paymentTermDays: f.paymentTermDays || '',
                discountPercent: discNum(f.discountPercent),
                defaultVendor: f.defaultVendor || ''
            }
            if (!data.name) { this.$message.warning("Type the customer's name."); return }
            if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
                this.$message.warning("That email address doesn't look right.")
                return
            }
            this.saving = true
            try {
                const r = await createInflowCustomer(data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const customer = { ...data, ...(r.customer || {}) }
                this.$message.success(`Customer ${customer.name} added`)
                this.$emit('created', customer)
                this.$emit('update:visible', false)
            } catch (e) {
                // a refused save (e.g. the name is taken) is reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) {
                    this.$message.error((e && e.message) || 'Failed to add the customer')
                }
            } finally {
                this.saving = false
            }
        }
    }
}
</script>

<style lang="scss" scoped>
.nc-form ::v-deep .el-form-item { margin-bottom: 14px; }
.nc-form ::v-deep .el-textarea__inner { font-family: inherit; }
.nc-pl { width: 200px; }
.nc-disc { width: 120px; }
.nc-full { width: 100%; }
.nc-hint { font-size: 12px; color: #909399; line-height: 1.5; margin-top: 4px; word-break: normal; }
</style>
