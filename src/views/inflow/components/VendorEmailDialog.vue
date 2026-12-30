<template>
    <!-- A vendor's email settings (user ask 2026-12-29): the mail account the
         invoices of its orders are emailed from — display name, email address,
         server, port, SSL mode, username, password. The password is kept
         encrypted on the server and never comes back; a blank box keeps it. -->
    <el-dialog :title="'Email settings — ' + ((vendor && vendor.name) || '')" :visible="visible" width="580px" top="8vh"
        append-to-body :close-on-click-modal="false" @open="reset" @update:visible="v => $emit('update:visible', v)">
        <div class="ve-intro">
            Invoices of this vendor's orders are emailed to the customer from this account
            (Sales Orders → Email Invoice).
        </div>
        <el-form :model="form" label-width="128px" size="small" :disabled="!canEdit" class="ve-form" @submit.native.prevent>
            <el-form-item label="Display Name">
                <el-input v-model="form.displayName" maxlength="120" :placeholder="(vendor && vendor.name) || 'The name the customer sees'" />
            </el-form-item>
            <el-form-item label="Email Address" required>
                <el-input v-model="form.email" maxlength="200" placeholder="sales@example.com" autocomplete="off" @input="onEmailInput" />
            </el-form-item>
            <el-form-item label="Server" required>
                <el-input v-model="form.host" maxlength="253" placeholder="smtp.example.com" autocomplete="off" />
            </el-form-item>
            <div class="ve-two">
                <el-form-item label="Port" required>
                    <el-select v-model="form.port" class="ve-full" @change="onPort">
                        <el-option v-for="p in ports" :key="p" :label="String(p)" :value="p" />
                    </el-select>
                </el-form-item>
                <el-form-item label="SSL Mode" required label-width="92px">
                    <el-select v-model="form.sslMode" class="ve-full" @change="onMode">
                        <el-option label="Explicit (STARTTLS)" value="explicit" />
                        <el-option label="Implicit (SSL/TLS)" value="implicit" />
                    </el-select>
                </el-form-item>
            </div>
            <el-form-item label="Username" required>
                <el-input v-model="form.username" maxlength="200" placeholder="Usually the email address" autocomplete="off" />
            </el-form-item>
            <el-form-item v-if="canEdit" label="Password" :required="!saved.hasPassword">
                <el-input v-model="form.password" type="password" show-password maxlength="500" autocomplete="new-password"
                    :placeholder="saved.hasPassword ? '••••••••  saved — leave blank to keep it' : 'Password'" />
                <div class="ve-hint">
                    Kept encrypted and never shown again. If the mailbox uses two-step sign-in, use an app password.
                </div>
            </el-form-item>
            <el-form-item v-else label="Password">
                <span class="ve-muted">{{ saved.hasPassword ? '•••••••• (saved)' : 'Not set' }}</span>
            </el-form-item>
        </el-form>

        <div v-if="result" class="ve-result" :class="result.ok ? 've-ok' : 've-bad'">
            <i :class="result.ok ? 'el-icon-success' : 'el-icon-warning'" />
            <span>{{ result.text }}</span>
        </div>

        <span slot="footer" class="ve-foot">
            <el-button v-if="canEdit && saved.ready" type="text" size="small" class="ve-remove" :loading="removing" @click="remove">Remove settings</el-button>
            <span class="ve-spacer" />
            <el-button v-if="canEdit && saved.ready" size="small" icon="el-icon-s-promotion" :loading="testing" :disabled="dirty"
                :title="dirty ? 'Save the changes first' : 'Send a short test message from this account'" @click="sendTest">Send test email</el-button>
            <el-button size="small" @click="$emit('update:visible', false)">{{ canEdit && dirty ? 'Cancel' : 'Close' }}</el-button>
            <el-button v-if="canEdit" type="primary" size="small" :loading="saving" :disabled="!dirty" @click="save">Save</el-button>
        </span>
    </el-dialog>
</template>

<script>
import { createInflowVendor, saveInflowVendorEmail, testInflowVendorEmail, deleteInflowVendorEmail } from '@/api/inflow'

const MODE_PORT = { explicit: 587, implicit: 465 }
const FIELDS = ['displayName', 'email', 'host', 'port', 'sslMode', 'username']
const EMAIL_RE = /^[^\s@<>,;"()]+@[^\s@<>,;"()]+\.[^\s@<>,;"()]+$/

export default {
    name: 'InflowVendorEmailDialog',
    props: {
        visible: { type: Boolean, default: false },
        // the vendor's row: { id, name, mail }
        vendor: { type: Object, default: null },
        canEdit: { type: Boolean, default: false }
    },
    data() {
        return {
            ports: [587, 465, 25, 2525],
            // what the server holds (never the password)
            saved: {},
            // the record's id once it exists (a vendor only its orders know has none yet)
            vendorId: null,
            form: this.blank(),
            saving: false,
            testing: false,
            removing: false,
            // { ok, text } — the last check, shown under the form
            result: null
        }
    },
    computed: {
        dirty() {
            const s = this.saved || {}
            const f = this.form
            if (f.password) return true
            if (!s.ready && !s.host) return FIELDS.some(k => k !== 'port' && k !== 'sslMode' && String(f[k] || '').trim())
            return FIELDS.some(k => String(f[k] == null ? '' : f[k]).trim() !== String(s[k] == null ? '' : s[k]))
        }
    },
    methods: {
        blank() {
            return { displayName: '', email: '', host: '', port: 587, sslMode: 'explicit', username: '', password: '' }
        },
        reset() {
            const v = this.vendor || {}
            const m = v.mail || {}
            this.saved = { ...m }
            this.vendorId = v.id || null
            this.form = m.host
                ? { displayName: m.displayName || '', email: m.email || '', host: m.host || '', port: m.port || 587, sslMode: m.sslMode || 'explicit', username: m.username || '', password: '' }
                : this.blank()
            this.lastEmail = this.form.email
            this.result = m.testedAt
                ? {
                    ok: m.testOk === true,
                    text: 'Last check ' + this.when(m.testedAt) + ': ' + (m.testOk === true ? 'the mail server accepted this account.' : (m.testError || 'it did not work.'))
                }
                : null
        },
        when(v) {
            const d = new Date(v)
            if (isNaN(d)) return ''
            return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
                d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
        },
        // the username is the email address until someone types another
        onEmailInput(v) {
            const f = this.form
            if (!f.username || f.username === this.lastEmail) f.username = v
            this.lastEmail = v
        },
        // port and SSL mode go in pairs: 587 ↔ Explicit, 465 ↔ Implicit
        onPort(p) {
            if (p === 465) this.form.sslMode = 'implicit'
            else if (p === 587) this.form.sslMode = 'explicit'
        },
        onMode(m) {
            const other = m === 'explicit' ? MODE_PORT.implicit : MODE_PORT.explicit
            if (this.form.port === other) this.form.port = MODE_PORT[m]
        },
        async save() {
            const f = this.form
            const data = {
                displayName: String(f.displayName || '').trim(),
                email: String(f.email || '').trim(),
                host: String(f.host || '').trim(),
                port: f.port,
                sslMode: f.sslMode,
                username: String(f.username || '').trim(),
                password: f.password || ''
            }
            if (!data.email || !EMAIL_RE.test(data.email)) { this.$message.warning('Type the Email Address invoices are sent from.'); return }
            if (!data.host) { this.$message.warning('Type the Server, for example smtp.zoho.com.'); return }
            if (!data.username) data.username = data.email
            if (!data.password && !this.saved.hasPassword) { this.$message.warning('Type the Password.'); return }
            this.saving = true
            this.result = null
            try {
                // a vendor only its orders know so far gets its record first, under the same name
                if (!this.vendorId) {
                    const c = await createInflowVendor({ name: this.vendor.name })
                    if (!c || c.success === false || !c.vendor) throw new Error((c && c.message) || 'Failed')
                    this.vendorId = c.vendor.id
                }
                const r = await saveInflowVendorEmail(this.vendorId, data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.saved = { ...r.mail }
                this.form.password = ''
                this.form.username = r.mail.username || data.username
                this.$emit('saved', { id: this.vendorId, mail: r.mail })
                // then sign in to the mail server (sends nothing), so a wrong
                // password shows now and not when an invoice is sent
                const t = await testInflowVendorEmail(this.vendorId, {}).catch(() => null)
                if (t && t.success !== false) {
                    this.saved = { ...t.mail }
                    this.result = t.ok
                        ? { ok: true, text: 'Saved. ' + t.message + ' — ready to send invoices.' }
                        : { ok: false, text: 'Saved, but the sign-in check failed: ' + t.message }
                    this.$emit('saved', { id: this.vendorId, mail: t.mail })
                } else {
                    this.result = { ok: false, text: 'Saved, but the sign-in check could not be run. Use Send test email to check it.' }
                }
            } catch (e) {
                this.fail(e, 'Failed to save the email settings')
            } finally {
                this.saving = false
            }
        },
        sendTest() {
            this.$prompt('Send a short test message from this account to:', 'Send test email', {
                inputValue: this.saved.email || '',
                inputPattern: EMAIL_RE,
                inputErrorMessage: "That doesn't look like an email address",
                confirmButtonText: 'Send',
                cancelButtonText: 'Cancel'
            }).then(async ({ value }) => {
                this.testing = true
                this.result = null
                try {
                    const t = await testInflowVendorEmail(this.vendorId, { to: String(value || '').trim() })
                    if (!t || t.success === false) throw new Error((t && t.message) || 'Failed')
                    this.saved = { ...t.mail }
                    this.result = t.ok
                        ? { ok: true, text: t.message + ' — check that it arrived.' }
                        : { ok: false, text: 'The test email was not sent: ' + t.message }
                    this.$emit('saved', { id: this.vendorId, mail: t.mail })
                } catch (e) {
                    this.fail(e, 'Failed to send the test email')
                } finally {
                    this.testing = false
                }
            }).catch(() => {})
        },
        remove() {
            this.$confirm(
                `Remove the email settings of "${this.vendor.name}"? Its saved password is deleted, and invoices of its orders can't be emailed until it is set up again.`,
                'Remove email settings',
                { type: 'warning', confirmButtonText: 'Remove', cancelButtonText: 'Cancel' }
            ).then(async () => {
                this.removing = true
                try {
                    const r = await deleteInflowVendorEmail(this.vendorId)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$message.success('Email settings removed')
                    this.$emit('saved', { id: this.vendorId, mail: r.mail })
                    this.$emit('update:visible', false)
                } catch (e) {
                    this.fail(e, 'Failed to remove the email settings')
                } finally {
                    this.removing = false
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
.ve-intro { font-size: 12px; color: #909399; line-height: 1.6; margin: -8px 0 14px; }
.ve-form ::v-deep .el-form-item { margin-bottom: 14px; }
.ve-two { display: grid; grid-template-columns: 1fr 1.25fr; column-gap: 8px; }
.ve-full { width: 100%; }
.ve-hint { font-size: 12px; color: #909399; line-height: 1.5; margin-top: 4px; }
.ve-muted { color: #909399; }
.ve-result {
    display: flex; align-items: flex-start; gap: 8px; font-size: 12px; line-height: 1.6;
    border-radius: 4px; padding: 8px 12px; margin-top: 2px; word-break: break-word;
    i { font-size: 15px; margin-top: 2px; flex: none; }
}
.ve-ok { background: #f0f9eb; border: 1px solid #e1f3d8; color: #529b2e; }
.ve-bad { background: #fdf6ec; border: 1px solid #faecd8; color: #b88230; }
.ve-foot { display: flex; align-items: center; }
.ve-spacer { flex: 1; }
.ve-remove { color: #F56C6C; }
</style>
