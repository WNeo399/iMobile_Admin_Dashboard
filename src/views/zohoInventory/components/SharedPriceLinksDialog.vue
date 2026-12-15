<template>
    <!-- Shared price links (2026-12-15): private links a colleague's AI
         assistant searches for our prices on the four lists. Prices only. -->
    <el-dialog title="Shared price links" :visible="visible" width="1080px" append-to-body
        @update:visible="v => $emit('update:visible', v)" @open="load">
        <div class="spl-bar">
            <el-button type="primary" size="small" icon="el-icon-plus" @click="openForm()">New link</el-button>
            <el-button size="small" icon="el-icon-refresh" :loading="loading" @click="load">Refresh</el-button>
        </div>
        <div class="spl-hint">
            <i class="el-icon-info" />
            A private link a colleague's AI assistant can search for our prices, e.g.
            <code>…?q=s24 plus screen imb</code>. Each answer lists the matching items with their
            Wholesale, SVIP, VIP and Platinum prices (AUD, ex GST) — no cost, no stock. Anyone with the
            link can search it: turn it off or make a new link to stop it.
        </div>
        <el-table v-loading="loading" :data="links" size="small" border>
            <el-table-column label="Used by" prop="name" min-width="130" />
            <el-table-column label="Enabled" width="80" align="center">
                <template slot-scope="s">
                    <el-switch :value="s.row.enabled" :disabled="s.row._saving" @change="v => toggle(s.row, v)" />
                </template>
            </el-table-column>
            <el-table-column label="Link" min-width="250">
                <template slot-scope="s">
                    <span class="spl-url" :title="s.row.url">{{ s.row.url }}</span>
                </template>
            </el-table-column>
            <el-table-column label="Searches" prop="uses" width="85" align="center" />
            <el-table-column label="Last search" min-width="190">
                <template slot-scope="s">
                    <el-popover v-if="s.row.recent && s.row.recent.length" trigger="hover" placement="left" width="380">
                        <div class="spl-recent-title">Recent searches (newest first)</div>
                        <div v-for="(r, i) in s.row.recent" :key="i" class="spl-recent">
                            <span class="spl-recent-q">{{ r.q || ('sku ' + r.sku) }}</span>
                            <span class="spl-recent-n">{{ r.results }} found · {{ fmt(r.at) }}</span>
                        </div>
                        <span slot="reference" class="spl-last">
                            {{ s.row.lastQuery }}
                            <span class="spl-when">{{ fmt(s.row.lastUsedAt) }}</span>
                        </span>
                    </el-popover>
                    <span v-else class="spl-when">{{ s.row.lastUsedAt ? fmt(s.row.lastUsedAt) : '—' }}</span>
                </template>
            </el-table-column>
            <el-table-column label="Note" prop="note" min-width="120" show-overflow-tooltip />
            <el-table-column label="Actions" width="150">
                <template slot-scope="s">
                    <div class="spl-acts">
                        <el-button size="mini" icon="el-icon-document-copy" :disabled="!s.row.enabled"
                            @click="copy(s.row)">Copy link</el-button>
                        <el-dropdown trigger="click" size="small" @command="c => more(c, s.row)">
                            <el-button size="mini" icon="el-icon-more" />
                            <el-dropdown-menu slot="dropdown">
                                <el-dropdown-item command="try" icon="el-icon-search" :disabled="!s.row.enabled">Try a search</el-dropdown-item>
                                <el-dropdown-item command="open" icon="el-icon-view" :disabled="!s.row.enabled">Open (how to use)</el-dropdown-item>
                                <el-dropdown-item command="edit" icon="el-icon-edit">Edit</el-dropdown-item>
                                <el-dropdown-item command="newLink" icon="el-icon-refresh-right">New link (old one stops working)</el-dropdown-item>
                                <el-dropdown-item command="delete" icon="el-icon-delete" divided>Remove</el-dropdown-item>
                            </el-dropdown-menu>
                        </el-dropdown>
                    </div>
                </template>
            </el-table-column>
        </el-table>

        <el-dialog :title="form._id ? 'Edit link' : 'New shared price link'" :visible.sync="formOpen" width="440px" append-to-body>
            <el-form label-width="80px" size="small" @submit.native.prevent>
                <el-form-item label="Used by" required>
                    <el-input v-model="form.name" maxlength="80" placeholder="Who will use it, e.g. the sales team AI assistant" />
                </el-form-item>
                <el-form-item label="Note">
                    <el-input v-model="form.note" maxlength="300" />
                </el-form-item>
                <el-form-item label="Enabled">
                    <el-switch v-model="form.enabled" />
                </el-form-item>
            </el-form>
            <span slot="footer">
                <el-button size="small" @click="formOpen = false">Cancel</el-button>
                <el-button size="small" type="primary" :loading="saving" @click="save">Save</el-button>
            </span>
        </el-dialog>
    </el-dialog>
</template>

<script>
import { listPriceLinks, addPriceLink, updatePriceLink, newPriceLink, deletePriceLink } from '@/api/stockMonitor'

const blank = () => ({ _id: null, name: '', note: '', enabled: true })

export default {
    name: 'SharedPriceLinksDialog',
    props: { visible: { type: Boolean, default: false } },
    data() {
        return { links: [], loading: false, saving: false, formOpen: false, form: blank() }
    },
    methods: {
        fmt(d) {
            if (!d) return ''
            return new Date(d).toLocaleString('en-AU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
        },
        async load() {
            this.loading = true
            try {
                const r = await listPriceLinks()
                this.links = (r.links || []).map(l => ({ ...l, _saving: false }))
            } finally {
                this.loading = false
            }
        },
        openForm(l) {
            this.form = l ? { _id: l._id, name: l.name, note: l.note || '', enabled: l.enabled } : blank()
            this.formOpen = true
        },
        async save() {
            const f = this.form
            if (!f.name.trim()) { this.$message.warning('Enter who the link is for'); return }
            this.saving = true
            try {
                const data = { name: f.name, note: f.note, enabled: f.enabled }
                if (f._id) {
                    await updatePriceLink(f._id, data)
                    this.$message.success('Saved')
                } else {
                    const r = await addPriceLink(data)
                    this.copy(r.link)
                }
                this.formOpen = false
                this.load()
            } finally {
                this.saving = false
            }
        },
        async copy(l) {
            try {
                await navigator.clipboard.writeText(l.url)
                this.$message.success('Link copied')
            } catch (e) {
                this.$alert(l.url, 'Price link')
            }
        },
        async toggle(l, v) {
            l._saving = true
            try {
                await updatePriceLink(l._id, { enabled: v })
                l.enabled = v
                this.$message.success(v ? 'Enabled' : 'Turned off — the link no longer works')
            } finally {
                l._saving = false
            }
        },
        async more(cmd, l) {
            if (cmd === 'edit') return this.openForm(l)
            if (cmd === 'open') return window.open(l.url + '?format=text', '_blank', 'noopener')
            if (cmd === 'try') {
                const words = await this.$prompt('Words from the product name, e.g. s24 plus screen imb', 'Try a search', { inputValue: '' })
                    .then(r => (r.value || '').trim(), () => '')
                if (words) window.open(`${l.url}?q=${encodeURIComponent(words)}&format=text`, '_blank', 'noopener')
                return
            }
            const ok = (msg, title) => this.$confirm(msg, title, { type: 'warning' }).then(() => true, () => false)
            if (cmd === 'newLink') {
                if (!(await ok(`Make a new link for ${l.name}? The link they have now stops working.`, 'New link'))) return
                const r = await newPriceLink(l._id)
                l.token = r.link.token
                l.url = r.link.url
                this.copy(l)
                return
            }
            if (cmd === 'delete') {
                if (!(await ok(`Remove the link for ${l.name}? It stops working at once.`, 'Remove'))) return
                await deletePriceLink(l._id)
                this.$message.success('Removed')
                this.load()
            }
        }
    }
}
</script>

<style lang="scss" scoped>
.spl-bar { display: flex; gap: 8px; margin-bottom: 10px; }
.spl-hint { font-size: 12px; color: #606266; background: #f4f8fd; border: 1px solid #dce8f7; border-radius: 4px; padding: 8px 10px; margin-bottom: 12px; line-height: 1.6;
    code { background: #fff; border: 1px solid #e4e7ed; border-radius: 3px; padding: 0 4px; font-size: 11px; } }
.spl-url { font-family: monospace; font-size: 11px; color: #606266; word-break: break-all; }
.spl-acts { display: flex; gap: 6px; align-items: center; }
.spl-last { cursor: default; font-size: 12px; }
.spl-when { display: block; font-size: 11px; color: #909399; }
.spl-recent-title { font-weight: 600; font-size: 12px; margin-bottom: 6px; }
.spl-recent { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; padding: 2px 0; border-bottom: 1px dashed #ebeef5; }
.spl-recent-q { color: #303133; word-break: break-word; }
.spl-recent-n { color: #909399; white-space: nowrap; }
</style>
