<template>
    <!-- The remark of an order or a credit note (user 2026-12-31): typed
         straight into the box, saved when the box is left. -->
    <div class="rk">
        <div class="rk-head">Remark
            <i v-if="saving" class="el-icon-loading rk-state" />
            <i v-else-if="saved" class="el-icon-circle-check rk-state rk-ok" />
        </div>
        <el-input v-if="canEdit" v-model="draft" type="textarea" :autosize="{ minRows: 2, maxRows: 8 }" :maxlength="max"
            resize="none" class="rk-box" @blur="submit" @input="saved = false" />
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
        return { draft: this.value || '', saving: false, saved: false }
    },
    computed: {
        changed() { return this.clean(this.draft) !== (this.value || '') }
    },
    watch: {
        // changed from outside while nothing is being typed here
        value(v) { if (!this.saving && this.clean(this.draft) !== (v || '')) this.draft = v || '' }
    },
    methods: {
        clean(v) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim() },
        async submit() {
            if (this.saving || !this.changed) return
            this.saving = true
            try {
                this.draft = await this.save(this.clean(this.draft))
                this.saved = true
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
.rk-state { margin-left: 6px; font-weight: normal; color: #909399; }
.rk-ok { color: #67c23a; }
.rk-text {
    padding: 8px 10px; border: 1px solid #ebeef5; border-radius: 4px; background: #fafafa;
    font-size: 13px; line-height: 1.5; color: #303133; white-space: pre-wrap; word-break: break-word;
}
.rk-none { color: #909399; font-size: 12px; }
.rk-box ::v-deep .el-textarea__inner { font-family: inherit; font-size: 13px; line-height: 1.5; color: #303133; }
</style>
