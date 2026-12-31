<template>
    <!-- Email an order's invoice to the customer (user ask 2026-12-29), from
         its vendor's mail account (InFlow → Vendor → Email settings). The PDF is
         InFlow's own when the order has one; else the invoice this browser
         draws from the order, the same one the preview shows. -->
    <el-dialog :title="title" :visible="visible" width="640px" top="7vh" append-to-body
        :close-on-click-modal="false" @open="load" @update:visible="v => $emit('update:visible', v)">
        <div v-loading="loading" class="ei-body">
            <template v-if="info">
                <el-alert v-if="!info.from.ready" type="warning" :closable="false" show-icon class="ei-alert">
                    <span slot="title">
                        {{ info.from.reason }}
                        <router-link to="/inflow/vendors" class="ei-link">Open InFlow → Company</router-link>
                    </span>
                </el-alert>
                <el-form label-width="88px" size="small" class="ei-form" @submit.native.prevent>
                    <el-form-item label="From">
                        <div class="ei-from">
                            <template v-if="info.from.ready">
                                <b>{{ info.from.displayName }}</b> &lt;{{ info.from.email }}&gt;
                            </template>
                            <span v-else class="ei-muted">{{ info.from.vendor || 'No company' }} — no email settings</span>
                        </div>
                    </el-form-item>
                    <el-form-item label="To" required>
                        <el-input ref="to" v-model="form.to" maxlength="1000" placeholder="customer@example.com" />
                        <div v-if="!info.customerHasEmail" class="ei-hint">
                            This customer has no email on its record — type one here (several: separate them with a comma). To keep it, add it on InFlow → Customer.
                        </div>
                    </el-form-item>
                    <el-form-item label="CC">
                        <el-input v-model="form.cc" maxlength="1000" placeholder="Optional — separate several with a comma" />
                    </el-form-item>
                    <el-form-item label="Subject" required>
                        <el-input v-model="form.subject" maxlength="200" />
                    </el-form-item>
                    <el-form-item label="Message" required>
                        <el-input v-model="form.body" type="textarea" :rows="8" maxlength="10000" />
                    </el-form-item>
                    <el-form-item label="Attached">
                        <span class="ei-file"><i class="el-icon-paperclip" /> {{ info.fileName }}</span>
                        <span class="ei-muted ei-src">{{ info.source === 'inflow' ? "InFlow's PDF" : 'made from the order, as in the preview' }}</span>
                    </el-form-item>
                </el-form>
                <div v-if="info.log && info.log.length" class="ei-log">
                    <div class="ei-log-head"><i class="el-icon-message" /> Already emailed</div>
                    <div v-for="(l, i) in info.log" :key="i" class="ei-log-row">
                        {{ when(l.at) }} · to {{ l.to }}<template v-if="l.cc">, cc {{ l.cc }}</template><template v-if="l.by"> · by {{ l.by }}</template>
                    </div>
                </div>
            </template>
        </div>
        <span slot="footer">
            <el-button size="small" @click="$emit('update:visible', false)">Cancel</el-button>
            <el-button type="primary" size="small" icon="el-icon-s-promotion" :loading="sending"
                :disabled="!info || !info.from.ready" @click="send">Send</el-button>
        </span>
    </el-dialog>
</template>

<script>
import { getInflowOrder, getInflowOrderEmail, sendInflowOrderEmail } from '@/api/inflow'
import { buildInflowInvoicePdf } from '@/utils/inflowInvoicePdf'

const EMAIL_RE = /^[^\s@<>,;"()]+@[^\s@<>,;"()]+\.[^\s@<>,;"()]+$/
const addresses = v => String(v || '').split(/[,;\s]+/).map(s => s.trim()).filter(Boolean)

export default {
    name: 'InflowEmailInvoiceDialog',
    props: {
        visible: { type: Boolean, default: false },
        // the order's row: { _id, invoiceNumber, … }
        order: { type: Object, default: null }
    },
    data() {
        return {
            loading: false,
            sending: false,
            info: null,
            form: { to: '', cc: '', subject: '', body: '' }
        }
    },
    computed: {
        title() {
            const o = this.order || {}
            const credit = this.info ? this.info.creditNote : Number(o.totalAmount) < 0
            return 'Email ' + (credit ? 'Credit Note' : 'Invoice') + (o.invoiceNumber ? ' — ' + o.invoiceNumber : '')
        }
    },
    methods: {
        async load() {
            this.info = null
            this.form = { to: '', cc: '', subject: '', body: '' }
            if (!this.order || !this.order._id) return
            const id = this.order._id
            this.loading = true
            try {
                const r = await getInflowOrderEmail(id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                // another order was opened meanwhile
                if (!this.order || this.order._id !== id) return
                this.info = r
                this.form = { to: r.to || '', cc: '', subject: r.subject || '', body: r.body || '' }
                if (!r.to) this.$nextTick(() => { if (this.$refs.to) this.$refs.to.focus() })
            } catch (e) {
                this.fail(e, 'Failed to prepare the email')
                this.$emit('update:visible', false)
            } finally {
                this.loading = false
            }
        },
        when(v) {
            const d = new Date(v)
            if (isNaN(d)) return ''
            return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
                d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
        },
        async send() {
            const f = this.form
            const to = addresses(f.to)
            const cc = addresses(f.cc)
            if (!to.length) { this.$message.warning("Type the customer's email address."); return }
            const wrong = to.concat(cc).find(a => !EMAIL_RE.test(a))
            if (wrong) { this.$message.warning(`"${wrong}" doesn't look like an email address.`); return }
            if (!String(f.subject || '').trim()) { this.$message.warning('The email needs a subject.'); return }
            if (!String(f.body || '').trim()) { this.$message.warning('The email needs a message.'); return }
            const id = this.order._id
            this.sending = true
            try {
                const data = { to: to.join(', '), cc: cc.join(', '), subject: String(f.subject).trim(), body: f.body }
                // no InFlow PDF: draw the invoice from the order, as the preview does
                if (this.info.source !== 'inflow') {
                    const o = await getInflowOrder(id)
                    if (!o || o.success === false || !o.order) throw new Error((o && o.message) || 'Could not load the order to make its invoice')
                    data.pdfBase64 = buildInflowInvoicePdf(o.order).output('datauristring')
                }
                const r = await sendInflowOrderEmail(id, data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(`${this.info.creditNote ? 'Credit note' : 'Invoice'} ${this.order.invoiceNumber || ''} emailed to ${r.sent.to}`)
                this.$emit('sent', { id, entry: r.sent })
                this.$emit('update:visible', false)
            } catch (e) {
                this.fail(e, 'Failed to email the invoice')
            } finally {
                this.sending = false
            }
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
.ei-body { min-height: 120px; }
.ei-alert { margin-bottom: 14px; }
.ei-link { margin-left: 6px; color: #409EFF; white-space: nowrap; }
.ei-form ::v-deep .el-form-item { margin-bottom: 12px; }
.ei-form ::v-deep .el-textarea__inner { font-family: inherit; line-height: 1.5; }
.ei-from { color: #303133; word-break: break-word; }
.ei-muted { color: #909399; }
.ei-hint { font-size: 12px; color: #909399; line-height: 1.5; margin-top: 4px; }
.ei-file { display: inline-block; background: #f4f4f5; border: 1px solid #e9e9eb; border-radius: 4px; padding: 0 10px; line-height: 26px; color: #606266; i { margin-right: 4px; } }
.ei-src { margin-left: 10px; font-size: 12px; }
.ei-log { border-top: 1px solid #ebeef5; padding-top: 10px; margin-top: 4px; font-size: 12px; color: #909399; line-height: 1.7; }
.ei-log-head { color: #606266; font-weight: 600; i { margin-right: 4px; } }
.ei-log-row { word-break: break-word; }
</style>
