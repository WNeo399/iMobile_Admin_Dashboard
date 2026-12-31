<template>
    <!-- A vendor's email settings (user ask 2026-12-29): the mail account the
         invoices of its orders are emailed from — display name, email address,
         server, port, SSL mode, username, password. The password is kept
         encrypted on the server and never comes back; a blank box keeps it.
         These are the vendor's DEFAULT settings; "Mailbox of" picks one user
         instead, who then sends this vendor's invoices from their own
         mailbox (user ask 2026-12-31). -->
    <el-dialog :title="'Email settings — ' + ((vendor && vendor.name) || '')" :visible="visible" width="580px" top="8vh"
        append-to-body :close-on-click-modal="false" @open="reset" @update:visible="v => $emit('update:visible', v)">
        <div class="ve-who">
            <span class="ve-who-label">Mailbox of</span>
            <el-select v-model="who" size="small" filterable class="ve-who-select" :disabled="saving || testing || removing" @change="loadForm">
                <el-option label="Default — all users" value="" />
                <el-option v-for="u in userChoices" :key="u.user" :label="u.username" :value="u.user">
                    <span>{{ u.username }}</span>
                    <span v-if="u.mail" class="ve-who-mail"><i class="el-icon-message" /> {{ u.mail }}</span>
                </el-option>
            </el-select>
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
import { createInflowVendor, saveInflowVendorEmail, testInflowVendorEmail, deleteInflowVendorEmail, listInflowMailUsers } from '@/api/inflow'

const MODE_PORT = { explicit: 587, implicit: 465 }
const FIELDS = ['displayName', 'email', 'host', 'port', 'sslMode', 'username']
const EMAIL_RE = /^[^\s@<>,;"()]+@[^\s@<>,;"()]+\.[^\s@<>,;"()]+$/

export default {
    name: 'InflowVendorEmailDialog',
    props: {
        visible: { type: Boolean, default: false },
        // the vendor's row: { id, name, mail, userMails }
        vendor: { type: Object, default: null },
        canEdit: { type: Boolean, default: false }
    },
    data() {
        return {
            ports: [587, 465, 25, 2525],
            // whose mailbox is on the form: '' = the vendor's default, else a username
            who: '',
            // the staff who can email invoices
            users: [],
            // what the server holds: the default, and each user's own
            defaultMail: {},
            userMails: [],
            // what the server holds for the mailbox on the form (never the password)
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
        // the users, plus anyone who has a mailbox here but is no longer on the list
        userChoices() {
            const own = {}
            this.userMails.forEach(x => { own[x.user] = x.email || '' })
            const rows = this.users.map(u => ({ user: u.user, username: u.username, mail: own[u.user] || '' }))
            const known = new Set(rows.map(r => r.user))
            this.userMails.forEach(x => { if (!known.has(x.user)) rows.push({ user: x.user, username: x.user, mail: x.email || '' }) })
            return rows
        },
        whoName() {
            const u = this.userChoices.find(x => x.user === this.who)
            return u ? u.username : this.who
        },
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
            this.vendorId = v.id || null
            this.who = ''
            this.defaultMail = { ...(v.mail || {}) }
            this.userMails = Array.isArray(v.userMails) ? v.userMails.slice() : []
            this.loadForm()
            listInflowMailUsers().then(r => { if (r && Array.isArray(r.users)) this.users = r.users }).catch(() => {})
        },
        // the form shows the chosen mailbox
        loadForm() {
            const m = (this.who ? this.userMails.find(x => x.user === this.who) : this.defaultMail) || {}
            this.saved = { ...m }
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
        // what a save / check / remove answered: kept here and shown on the row
        took(r) {
            if (Array.isArray(r.userMails)) this.userMails = r.userMails
            if (!this.who) this.defaultMail = { ...r.mail }
            this.saved = { ...r.mail }
            this.$emit('saved', { id: this.vendorId, mail: this.defaultMail, userMails: this.userMails })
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
                const who = this.who
                const r = await saveInflowVendorEmail(this.vendorId, data, who)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.took(r)
                this.form.password = ''
                this.form.username = r.mail.username || data.username
                // then sign in to the mail server (sends nothing), so a wrong
                // password shows now and not when an invoice is sent
                const t = await testInflowVendorEmail(this.vendorId, {}, who).catch(() => null)
                if (t && t.success !== false) {
                    this.took(t)
                    this.result = t.ok
                        ? { ok: true, text: 'Saved. ' + t.message + ' — ready to send invoices.' }
                        : { ok: false, text: 'Saved, but the sign-in check failed: ' + t.message }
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
                    const t = await testInflowVendorEmail(this.vendorId, { to: String(value || '').trim() }, this.who)
                    if (!t || t.success === false) throw new Error((t && t.message) || 'Failed')
                    this.took(t)
                    this.result = t.ok
                        ? { ok: true, text: t.message + ' — check that it arrived.' }
                        : { ok: false, text: 'The test email was not sent: ' + t.message }
                } catch (e) {
                    this.fail(e, 'Failed to send the test email')
                } finally {
                    this.testing = false
                }
            }).catch(() => {})
        },
        remove() {
            const who = this.who
            this.$confirm(
                who
                    ? `Remove ${this.whoName}'s own mailbox for "${this.vendor.name}"? Its saved password is deleted, and ${this.whoName} sends from the company's default account again.`
                    : `Remove the email settings of "${this.vendor.name}"? Its saved password is deleted, and invoices of its orders can't be emailed until it is set up again.`,
                'Remove email settings',
                { type: 'warning', confirmButtonText: 'Remove', cancelButtonText: 'Cancel' }
            ).then(async () => {
                this.removing = true
                try {
                    const r = await deleteInflowVendorEmail(this.vendorId, who)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$message.success('Email settings removed')
                    this.took(r)
                    // a user's mailbox removed: back on the default, the window stays
                    if (who) { this.who = ''; this.loadForm() } else this.$emit('update:visible', false)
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
.ve-who { display: flex; align-items: center; margin: -8px 0 16px; padding-bottom: 14px; border-bottom: 1px solid #ebeef5; }
.ve-who-label { width: 116px; padding-right: 12px; text-align: right; font-size: 14px; color: #606266; flex: none; }
.ve-who-select { flex: 1; }
.ve-who-mail { float: right; color: #909399; font-size: 12px; margin-left: 16px; }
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
