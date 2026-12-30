<template>
    <!-- The quantity of an order / credit note line (user 2026-12-30): it
         starts at 1 on a new line and has − / + beside it. The value stays
         the text in the box — the dialogs' own rules read it — so any number
         can still be typed; the buttons and ↑ / ↓ move it by one, never under
         `min`. -->
    <div class="iq" :class="{ 'iq-bad': bad }">
        <button type="button" class="iq-btn iq-minus" tabindex="-1" :disabled="!canDown" title="One less" @click="step(-1)">
            <i class="el-icon-minus" />
        </button>
        <el-input :value="value" size="mini" inputmode="decimal" class="iq-input"
            @input="$emit('input', $event)" @focus="$event.target.select()"
            @keydown.up.native.prevent="step(1)" @keydown.down.native.prevent="step(-1)" />
        <button type="button" class="iq-btn iq-plus" tabindex="-1" title="One more" @click="step(1)">
            <i class="el-icon-plus" />
        </button>
    </div>
</template>

<script>
// " 1,200 " → 1200; blank or junk → 0
const numOf = (v) => {
    const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''))
    return isFinite(n) ? n : 0
}

export default {
    name: 'InflowQtyStepper',
    props: {
        value: { type: [String, Number], default: '' },
        // the lowest the buttons go — Edit order gives what is already
        // dispatched. Never under 1.
        min: { type: Number, default: 1 },
        // the dialog's own check says the quantity is wrong
        bad: { type: Boolean, default: false }
    },
    computed: {
        floor() { return Math.max(1, Number(this.min) || 0) },
        canDown() { return numOf(this.value) > this.floor }
    },
    methods: {
        step(d) {
            const n = numOf(this.value)
            // nothing usable in the box: either button starts it at the lowest
            let next = n > 0 ? Math.round((n + d) * 1000) / 1000 : this.floor
            if (next < this.floor) next = this.floor
            if (String(next) !== String(this.value == null ? '' : this.value).trim()) this.$emit('input', String(next))
        }
    }
}
</script>

<style lang="scss" scoped>
.iq {
    display: flex; align-items: stretch; height: 26px; margin: 1px 0;
    border: 1px solid #dcdfe6; border-radius: 4px; background: #fff; overflow: hidden;
    transition: border-color .15s;
    &:focus-within { border-color: #409EFF; }
    &.iq-bad { border-color: #f56c6c; }
}
.iq-btn {
    flex: 0 0 22px; padding: 0; border: 0; outline: none;
    background: #f5f7fa; color: #606266; font-size: 11px; line-height: 1; cursor: pointer;
    &:hover:not(:disabled) { color: #409EFF; background: #ecf5ff; }
    &:disabled { color: #c0c4cc; cursor: not-allowed; }
}
.iq-minus { border-right: 1px solid #dcdfe6; }
.iq-plus { border-left: 1px solid #dcdfe6; }
.iq .iq-input { flex: 1; min-width: 0; }
// the box inside has no frame of its own, whatever the table around it gives
// its inputs
.iq .iq-input ::v-deep .el-input__inner {
    height: 24px; line-height: 24px; padding: 0 2px;
    border: 0 !important; border-radius: 0; background: transparent !important;
    text-align: center;
}
</style>
