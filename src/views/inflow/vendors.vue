<template>
    <!-- InFlow → Vendor (user ask 2026-12-29): each vendor's details for the
         invoices drawn in the dashboard (orders without an InFlow PDF) —
         address, email, tel, mobile and the bank details — new vendors for
         Sales Orders → New Order to offer, and each vendor's email settings:
         the mail account its invoices are emailed from. -->
    <div class="inflow-vendors app-container">
        <div class="iv-head">
            <el-input v-model="search" size="small" clearable class="iv-search"
                placeholder="Search name, email, phone or ABN…" prefix-icon="el-icon-search" @input="page = 1" />
            <span class="iv-spacer" />
            <span class="iv-meta">{{ filtered.length.toLocaleString() }} vendor{{ filtered.length === 1 ? '' : 's' }}</span>
            <el-button v-hasPermi="['inflow:order:create']" size="small" type="primary" icon="el-icon-plus" @click="openNew">New Company</el-button>
            <el-button size="small" icon="el-icon-refresh" :loading="loading" @click="load">Refresh</el-button>
        </div>

        <el-table v-loading="loading" :data="paged" border size="mini" height="calc(100vh - 210px)" @sort-change="onSort">
            <el-table-column prop="name" label="Company" min-width="170" sortable="custom" show-overflow-tooltip>
                <template slot-scope="s">
                    <el-tag v-if="s.row.isDefault" size="mini" type="success" effect="plain" class="iv-def"
                        title="New Order starts with this company">Default</el-tag>
                    <span class="iv-name" @click="openEdit(s.row)">{{ s.row.name }}</span>
                </template>
            </el-table-column>
            <el-table-column label="Address" min-width="140" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.address">{{ oneLine(s.row.address) }}</span><span v-else class="iv-muted">—</span></template>
            </el-table-column>
            <el-table-column label="Email" min-width="150" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.email">{{ s.row.email }}</span><span v-else class="iv-muted">—</span></template>
            </el-table-column>
            <el-table-column label="Tel" width="108" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.phone">{{ s.row.phone }}</span><span v-else class="iv-muted">—</span></template>
            </el-table-column>
            <el-table-column label="Mobile" width="108" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.mobile">{{ s.row.mobile }}</span><span v-else class="iv-muted">—</span></template>
            </el-table-column>
            <el-table-column label="Bank Detail" min-width="190" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="bankLine(s.row)">{{ bankLine(s.row) }}</span><span v-else class="iv-muted">—</span></template>
            </el-table-column>
            <!-- the mail account this vendor's invoices are emailed from -->
            <el-table-column label="Email Settings" min-width="190" show-overflow-tooltip>
                <template slot-scope="s">
                    <span v-if="s.row.mail && s.row.mail.ready" class="iv-mail" :title="mailTitle(s.row.mail)" @click="openEmail(s.row)">
                        <i :class="s.row.mail.testOk === false ? 'el-icon-warning iv-mail-warn' : 'el-icon-success iv-mail-ok'" />{{ s.row.mail.email }}
                    </span>
                    <el-button v-else-if="canEdit || (s.row.userMails && s.row.userMails.length)" size="mini" type="text" icon="el-icon-message" class="iv-mail-setup" @click="openEmail(s.row)">{{ canEdit ? 'Set up' : 'View' }}</el-button>
                    <span v-else class="iv-muted">Not set up</span>
                    <!-- users who send from their own mailbox for this vendor -->
                    <span v-if="s.row.userMails && s.row.userMails.length" class="iv-mail-users" :title="userMailsTitle(s.row.userMails)" @click="openEmail(s.row)">
                        +{{ s.row.userMails.length }} {{ s.row.userMails.length === 1 ? 'user' : 'users' }}
                    </span>
                </template>
            </el-table-column>
            <el-table-column prop="orderCount" label="Orders" width="96" align="right" sortable="custom">
                <template slot-scope="s"><span :class="{ 'iv-muted': !s.row.orderCount }">{{ (s.row.orderCount || 0).toLocaleString() }}</span></template>
            </el-table-column>
            <el-table-column label="" width="108" align="center">
                <template slot-scope="s">
                    <el-button size="mini" type="text" @click="openEdit(s.row)">{{ canEdit ? 'Edit' : 'Details' }}</el-button>
                    <el-button v-if="canEdit && s.row.id && !s.row.orderCount" size="mini" type="text" class="iv-del"
                        title="No order uses this company" @click="remove(s.row)">Delete</el-button>
                </template>
            </el-table-column>
            <template slot="empty"><span>{{ all.length ? 'No companies match.' : 'No companies yet.' }}</span></template>
        </el-table>

        <div class="iv-pager">
            <el-pagination background layout="total, sizes, prev, pager, next"
                :total="filtered.length" :page-size="pageSize" :page-sizes="[25, 50, 100]"
                :current-page="page" @current-change="p => page = p" @size-change="onSize" />
        </div>

        <!-- Add a vendor, or view / edit one -->
        <el-dialog :title="row ? row.name : 'New Company'" :visible.sync="visible" width="660px" top="6vh"
            append-to-body :close-on-click-modal="false">
            <el-form :model="form" label-width="122px" size="small" :disabled="!canEdit" class="iv-form" @submit.native.prevent>
                <div class="iv-sec">Company Info</div>
                <el-form-item label="Company Name" required>
                    <el-input v-model="form.name" maxlength="200" :disabled="nameLocked" placeholder="Company name" />
                    <div v-if="nameLocked" class="iv-hint">Its orders use this name, so it can't change.</div>
                </el-form-item>
                <el-form-item label="Address">
                    <el-input v-model="form.address" type="textarea" :rows="2" maxlength="500"
                        placeholder="12/105 Cochranes Road&#10;Moorabbin, VIC  Australia  3189" />
                </el-form-item>
                <el-form-item label="Email">
                    <el-input v-model="form.email" maxlength="200" placeholder="name@example.com" />
                </el-form-item>
                <div class="iv-two">
                    <el-form-item label="Tel"><el-input v-model="form.phone" maxlength="60" placeholder="Telephone" /></el-form-item>
                    <el-form-item label="Mobile"><el-input v-model="form.mobile" maxlength="60" placeholder="Mobile" /></el-form-item>
                </div>
                <el-form-item label="Default">
                    <el-checkbox v-model="form.isDefault">Default company for new orders</el-checkbox>
                    <div class="iv-hint">Sales Orders → New Order starts with this company, unless the customer has its own (InFlow → Customer). One company at a time.</div>
                </el-form-item>

                <div class="iv-sec">Bank Detail</div>
                <div class="iv-two">
                    <el-form-item label="Bank"><el-input v-model="form.bank" maxlength="120" placeholder="Bank" /></el-form-item>
                    <el-form-item label="Name"><el-input v-model="form.accountName" maxlength="200" placeholder="Account name" /></el-form-item>
                </div>
                <div class="iv-two">
                    <el-form-item label="ABN"><el-input v-model="form.abn" maxlength="30" placeholder="ABN" /></el-form-item>
                    <span />
                </div>
                <div class="iv-two">
                    <el-form-item label="BSB"><el-input v-model="form.bsb" maxlength="20" placeholder="000-000" /></el-form-item>
                    <el-form-item label="ACC"><el-input v-model="form.acc" maxlength="40" placeholder="Account number" /></el-form-item>
                </div>
                <div class="iv-note">
                    These details are printed on the invoices the dashboard makes for this company's orders (orders without an InFlow PDF{{ row && row.generatedCount ? ` — ${row.generatedCount} so far` : '' }}).
                    A blank field is left off.
                </div>
            </el-form>
            <span slot="footer">
                <el-button size="small" @click="visible = false">{{ canEdit ? 'Cancel' : 'Close' }}</el-button>
                <el-button v-if="canEdit" type="primary" size="small" :loading="saving" @click="save">{{ row ? 'Save' : 'Add Company' }}</el-button>
            </span>
        </el-dialog>

        <!-- The mail account a vendor's invoices are emailed from -->
        <vendor-email-dialog :visible.sync="emailVisible" :vendor="emailRow" :can-edit="canEdit" @saved="onEmailSaved" />
    </div>
</template>

<script>
import { getInflowVendors, createInflowVendor, updateInflowVendor, deleteInflowVendor } from '@/api/inflow'
import { checkPermi } from '@/utils/permission'
import VendorEmailDialog from './components/VendorEmailDialog'

// phone = Tel; accountName = the bank account's Name
const FIELDS = ['address', 'email', 'phone', 'mobile', 'bank', 'accountName', 'abn', 'bsb', 'acc']
const BLANK = FIELDS.reduce((o, k) => { o[k] = ''; return o }, { name: '', isDefault: false })
const has = (v, q) => String(v || '').toLowerCase().indexOf(q) !== -1

export default {
    name: 'InflowVendors',
    components: { VendorEmailDialog },
    data() {
        return {
            loading: false,
            all: [],
            search: '',
            page: 1,
            pageSize: 25,
            sort: 'orderCount',
            order: 'descending',
            // the dialog (row = null → a new vendor)
            visible: false,
            saving: false,
            row: null,
            form: { ...BLANK },
            // the Email settings dialog
            emailVisible: false,
            emailRow: null
        }
    },
    computed: {
        // Adding and editing vendors goes with creating orders.
        canEdit() { return checkPermi(['inflow:order:create']) },
        // An order carries the vendor's name, so it stays once one uses it.
        nameLocked() { return !!(this.row && (this.row.orderCount || 0) > 0) },
        filtered() {
            const q = (this.search || '').trim().toLowerCase()
            const rows = q
                ? this.all.filter(v => [v.name, v.email, v.phone, v.mobile, v.abn, v.address].some(x => has(x, q)))
                : this.all.slice()
            const dir = this.order === 'ascending' ? 1 : -1
            const key = this.sort
            rows.sort((a, b) => {
                const av = a[key], bv = b[key]
                const c = typeof av === 'string' || typeof bv === 'string'
                    ? String(av || '').localeCompare(String(bv || ''))
                    : (av || 0) - (bv || 0)
                return c * dir || String(a.name).localeCompare(String(b.name))
            })
            return rows
        },
        paged() {
            const start = (this.page - 1) * this.pageSize
            return this.filtered.slice(start, start + this.pageSize)
        }
    },
    created() {
        this.load()
    },
    methods: {
        async load() {
            this.loading = true
            try {
                const r = await getInflowVendors()
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.all = r.rows || []
            } catch (e) {
                this.fail(e, 'Failed to load companies')
            } finally {
                this.loading = false
            }
        },
        onSort({ prop, order }) {
            this.sort = order ? prop : 'orderCount'
            this.order = order || 'descending'
            this.page = 1
        },
        onSize(s) { this.pageSize = s; this.page = 1 },
        oneLine(v) { return String(v || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).join(', ') },
        // "Sample Bank · Sample Pty Ltd · ABN 11 111 111 111 · BSB 000-000 · ACC 1234 5678"
        bankLine(v) {
            return [v.bank, v.accountName, v.abn && 'ABN ' + v.abn, v.bsb && 'BSB ' + v.bsb, v.acc && 'ACC ' + v.acc].filter(Boolean).join(' · ')
        },
        // "From iMobile Store <sales@…> · smtp.zoho.com:587"
        mailTitle(m) {
            const from = (m.displayName ? m.displayName + ' ' : '') + '<' + m.email + '>'
            const check = m.testOk === false ? ' · the last check failed' : ''
            return 'Invoices are emailed from ' + from + ' · ' + m.host + ':' + m.port + check
        },
        userMailsTitle(list) {
            return 'Own mailbox: ' + list.map(x => x.user + ' <' + x.email + '>').join(', ')
        },
        openEmail(row) {
            this.emailRow = row
            this.emailVisible = true
        },
        // saved, checked or removed: the row shows it at once (a vendor only
        // its orders knew has its record now)
        onEmailSaved({ id, mail, userMails }) {
            const row = this.emailRow
            if (!row) return
            if (id && !row.id) this.$set(row, 'id', id)
            this.$set(row, 'mail', mail)
            if (userMails) this.$set(row, 'userMails', userMails)
        },
        openNew() {
            this.row = null
            this.form = { ...BLANK }
            this.visible = true
        },
        openEdit(row) {
            this.row = row
            this.form = FIELDS.reduce((o, k) => { o[k] = row[k] || ''; return o }, { name: row.name || '', isDefault: !!row.isDefault })
            this.visible = true
        },
        async save() {
            const f = this.form
            const data = FIELDS.reduce((o, k) => { o[k] = String(f[k] || '').trim(); return o }, {})
            const name = String(f.name || '').replace(/\s+/g, ' ').trim()
            if (!name) { this.$message.warning("Type the company's name."); return }
            if (data.email && data.email.indexOf('@') < 1) {
                this.$message.warning("That email address doesn't look right.")
                return
            }
            const isNew = !this.row
            // a vendor only its orders know so far has no record yet: it is added under the same name
            const create = isNew || !this.row.id
            if (create || !this.nameLocked) data.name = name
            // the Default mark, only when it was changed
            if (!!f.isDefault !== !!(this.row && this.row.isDefault)) data.isDefault = !!f.isDefault
            this.saving = true
            try {
                const r = create ? await createInflowVendor(data) : await updateInflowVendor(this.row.id, data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const saved = (r.vendor && r.vendor.name) || name
                this.$message.success(isNew ? `Company ${saved} added` : `${saved} saved`)
                this.visible = false
                this.load()
            } catch (e) {
                this.fail(e, 'Failed to save the company')
            } finally {
                this.saving = false
            }
        },
        remove(row) {
            this.$confirm(`Delete the company "${row.name}"? Its details are removed for good.`, 'Delete company', {
                type: 'warning', confirmButtonText: 'Delete', cancelButtonText: 'Cancel'
            }).then(async () => {
                try {
                    const r = await deleteInflowVendor(row.id)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$message.success('Company deleted')
                    this.load()
                } catch (e) {
                    this.fail(e, 'Failed to delete the company')
                }
            }).catch(() => {})
        },
        // A request that failed is already reported by the request layer
        // (utils/request); only a "success: false" answer is reported here.
        fail(e, fallback) {
            if (e && (e.isAxiosError || typeof e === 'string')) return
            this.$message.error((e && e.message) || fallback)
        }
    }
}
</script>

<style lang="scss" scoped>
.inflow-vendors { padding: 12px 16px; }
.iv-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.iv-search { width: 280px; }
.iv-spacer { flex: 1; }
.iv-meta { font-size: 12px; color: #909399; margin-right: 6px; white-space: nowrap; }
.iv-pager { margin-top: 10px; text-align: right; }
.iv-muted { color: #c0c4cc; }
.iv-name { color: #409EFF; cursor: pointer; }
.iv-name:hover { color: #66b1ff; }
.iv-del { color: #F56C6C; }
.iv-def { margin-right: 6px; }
.iv-mail { cursor: pointer; color: #606266; i { margin-right: 5px; } }
.iv-mail:hover { color: #409EFF; }
.iv-mail-ok { color: #67C23A; }
.iv-mail-warn { color: #E6A23C; }
.iv-mail-setup { padding: 0; }
.iv-mail-users { cursor: pointer; color: #909399; font-size: 12px; margin-left: 8px; }
.iv-mail-users:hover { color: #409EFF; }
.iv-sec { font-weight: 600; font-size: 13px; color: #303133; margin: 4px 0 12px; padding-bottom: 6px; border-bottom: 1px solid #ebeef5; }
.iv-sec:not(:first-child) { margin-top: 20px; }
.iv-form ::v-deep .el-form-item { margin-bottom: 14px; }
.iv-form ::v-deep .el-textarea__inner { font-family: inherit; }
.iv-two { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8px; }
.iv-hint { font-size: 12px; color: #909399; line-height: 1.5; margin-top: 4px; }
.iv-note { font-size: 12px; color: #909399; line-height: 1.6; background: #f7f9fc; border: 1px solid #ebeef5; border-radius: 4px; padding: 8px 12px; margin-top: 4px; }
</style>
