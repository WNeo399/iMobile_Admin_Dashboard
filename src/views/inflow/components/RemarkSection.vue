<template>
    <!-- The remark of an order or a credit note (user 2026-12-31): the
         dashboard's own note — shown here, edited in place. It is not printed
         on the invoice and not shown to the customer. -->
    <div class="rk">
        <div class="rk-head">Remark
            <el-button v-if="canEdit && !editing" type="text" size="mini" icon="el-icon-edit" class="rk-edit" @click="start">{{ value ? 'Edit' : 'Add' }}</el-button>
        </div>
        <template v-if="editing">
            <el-input ref="box" v-model="draft" type="textarea" :rows="3" :maxlength="max" show-word-limit resize="none"
                class="rk-box" @keydown.native.esc.stop="cancel" />
            <div class="rk-acts">
                <el-button size="mini" :disabled="saving" @click="cancel">Cancel</el-button>
                <el-button size="mini" type="primary" :loading="saving" :disabled="!changed" @click="submit">Save</el-button>
            </div>
        </template>
        <div v-else-if="value" class="rk-text">{{ value }}</div>
        <div v-else class="rk-none">No remark.</div>
    </div>
</template>

<script>
export default {
    name: 'RemarkSection',
    props: {
        value: { type: String, default: '' },
        canEdit: { type: Boolean, default: false },
        // async (text) => the saved text; throws when the save was refused
        save: { type: Function, required: true },
        max: { type: Number, default: 2000 }
    },
    data() {
        return { editing: false, draft: '', saving: false }
    },
    computed: {
        changed() { return this.clean(this.draft) !== (this.value || '') }
    },
    methods: {
        clean(v) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim() },
        start() {
            this.draft = this.value || ''
            this.editing = true
            this.$nextTick(() => { if (this.$refs.box) this.$refs.box.focus() })
        },
        cancel() {
            if (this.saving) return
            this.editing = false
        },
        async submit() {
            if (this.saving || !this.changed) return
            this.saving = true
            try {
                const saved = await this.save(this.clean(this.draft))
                this.editing = false
                this.$message.success(saved ? 'Remark saved' : 'Remark removed')
            } catch (e) {
                // a refused save is reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error((e && e.message) || 'Failed to save the remark')
            } finally {
                this.saving = false
            }
        }
    }
}
</script>

<style lang="scss" scoped>
.rk-head { font-weight: 600; font-size: 13px; color: #303133; margin: 14px 0 6px; }
.rk-edit { float: right; padding: 0; font-weight: normal; }
.rk-text {
    padding: 8px 10px; border: 1px solid #ebeef5; border-radius: 4px; background: #fafafa;
    font-size: 13px; line-height: 1.5; color: #303133; white-space: pre-wrap; word-break: break-word;
}
.rk-none { color: #909399; font-size: 12px; }
.rk-box ::v-deep .el-textarea__inner { font-family: inherit; font-size: 13px; line-height: 1.5; color: #303133; }
.rk-box ::v-deep .el-textarea__inner:focus { border-color: #409EFF; }
.rk-acts { margin-top: 6px; text-align: right; }
</style>
