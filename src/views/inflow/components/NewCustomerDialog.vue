<template>
    <!-- New customer from Sales Orders → New Order (user ask 2026-12-29): the
         same details as InFlow → Customer's New Customer, saved the same way
         (POST /inflow/customers). The order's own dialog stays open behind. -->
    <el-dialog title="New Customer" :visible="visible" width="580px" top="8vh" append-to-body
        :close-on-click-modal="false" @open="reset" @update:visible="v => $emit('update:visible', v)">
        <el-form :model="form" size="small" label-position="top" class="nc-form" @submit.native.prevent>
            <div class="nc-sec">
                <div class="nc-sec-title">Contact</div>
                <div class="nc-grid">
                    <el-form-item label="Customer name" required class="nc-full">
                        <el-input ref="name" v-model="form.name" maxlength="200" placeholder="Customer name" />
                    </el-form-item>
                    <el-form-item label="Contact name">
                        <el-input v-model="form.contactName" maxlength="100" placeholder="Who we deal with" />
                    </el-form-item>
                    <el-form-item label="Phone">
                        <el-input v-model="form.phone" maxlength="60" placeholder="Phone number" />
                    </el-form-item>
                    <el-form-item label="Email" class="nc-full">
                        <email-tags v-model="form.emails" />
                    </el-form-item>
                    <el-form-item label="Address" class="nc-full">
                        <el-input v-model="form.address" type="textarea" :rows="2" maxlength="500" placeholder="Address" />
                    </el-form-item>
                </div>
            </div>
            <div class="nc-sec">
                <div class="nc-sec-title">Orders</div>
                <div class="nc-grid">
                    <el-form-item label="Price list">
                        <el-select v-model="form.priceList" clearable placeholder="No price list" class="nc-wide">
                            <el-option v-for="p in priceLists" :key="p.key" :label="p.label" :value="p.key" />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="Payment terms">
                        <el-select v-model="form.paymentTermDays" clearable placeholder="No payment terms" class="nc-wide">
                            <el-option v-for="d in termDays" :key="d" :label="d + ' days'" :value="d" />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="Discount">
                        <el-input v-model="form.discountPercent" maxlength="6" placeholder="0" class="nc-wide"><template slot="append">%</template></el-input>
                    </el-form-item>
                    <el-form-item label="Default company">
                        <el-select v-model="form.defaultVendor" clearable filterable class="nc-wide"
                            :placeholder="generalVendor ? generalVendor + ' (default)' : 'No default company'">
                            <el-option v-for="v in vendorOptions" :key="v" :label="v" :value="v" />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="Remark" class="nc-full">
                        <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="2000" placeholder="Notes about this customer" />
                    </el-form-item>
                </div>
            </div>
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
import EmailTags, { badEmail } from './EmailTags'

// The four Zoho Inventory price lists (the backend's CUSTOMER_PRICE_LISTS).
const PRICE_LISTS = [
    { key: 'platinum', label: 'Platinum' },
    { key: 'vip', label: 'VIP' },
    { key: 'svip', label: 'SVIP' },
    { key: 'wholesale', label: 'Wholesale' }
]
const BLANK = { name: '', contactName: '', phone: '', emails: [], address: '', remark: '', priceList: '', defaultVendor: '', paymentTermDays: '', discountPercent: '' }

export default {
    name: 'InflowNewCustomerDialog',
    components: { EmailTags },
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
            this.form = { ...BLANK, emails: [], name: this.name || '' }
            this.saving = false
            this.$nextTick(() => { if (this.$refs.name) this.$refs.name.focus() })
        },
        async save() {
            if (this.saving) return
            const f = this.form
            if (discBad(f.discountPercent)) { this.$message.warning('The discount is a percentage from 0 to 100.'); return }
            const data = {
                name: String(f.name || '').replace(/\s+/g, ' ').trim(),
contactName: String(f.contactName || '').replace(/\s+/g, ' ').trim(),
                phone: String(f.phone || '').trim(),
                email: (f.emails || []).join(', '),
                address: String(f.address || '').trim(),
                remark: String(f.remark || '').trim(),
                priceList: f.priceList || '',
                paymentTermDays: f.paymentTermDays || '',
                discountPercent: discNum(f.discountPercent),
                defaultVendor: f.defaultVendor || ''
            }
            if (!data.name) { this.$message.warning("Type the customer's name."); return }
            const wrong = badEmail(f.emails)
            if (wrong) { this.$message.warning(`"${wrong}" doesn't look like an email address.`); return }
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
.nc-form ::v-deep .el-form-item { margin-bottom: 12px; }
.nc-form ::v-deep .el-form-item__label { padding: 0; line-height: 22px; font-size: 12px; color: #909399; }
.nc-sec { border: 1px solid #ebeef5; border-radius: 6px; padding: 12px 16px 2px; margin-bottom: 12px; background: #fff; }
.nc-sec-title { font-size: 13px; font-weight: 600; color: #303133; margin-bottom: 8px; }
.nc-grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; }
.nc-full { grid-column: 1 / -1; }
.nc-wide { width: 100%; }

.nc-form ::v-deep .el-textarea__inner { font-family: inherit; }
</style>
