/**
 * 轮证中心 —— 对应原型 `index.html` 的 `F.轮证中心` / `wrTab` / `wrDetail`
 *
 * 原型（L1762-1767）：
 * ```js
 * const WR={t:'牛证',u:'HSI'};
 * const WRU=[['恒生指数','HSI'],['腾讯控股','00700'],['美团-W','03690'],['阿里巴巴-W','09988'],['小米集团-W','01810']];
 * F.轮证中心=()=>{fpage('轮证中心',`<div class="seg" id="wrSeg"></div><div class="seg" id="wrU"></div><div class="fcard" id="wrBody"></div>`);wrTab(WR.t)};
 * function wrTab(t){
 *   WR.t=t;
 *   seg('wrSeg',['牛证','熊证','认购证','认沽证'],t,'wrTab');
 *   seg('wrU',WRU,WR.u,'wrU');
 *   const r=rng(t+WR.u), b=Q[WR.u].p, bull=/牛|购/.test(t), cb=/牛|熊/.test(t);
 *   fill('wrBody',tbl(['名称','现价','杠杆',cb?'收回价':'行使价','到期'],
 *     ['摩通','法兴','瑞银','中银','汇丰','高盛','麦银','国君'].map((s,j)=>{
 *       const n=Q[WR.u].name.slice(0,2)+s+t[0]+String.fromCharCode(65+j),
 *             c=String(60000+((r()*9999)|0)),
 *             p=(r()*.3+.02).toFixed(3),
 *             lv=(r()*14+3).toFixed(1)+'x';
 *       return {c:[
 *         `${n}<small>${c}</small>`,
 *         `<b class="num">${p}</b><small>${pc((r()-.45)*30)}</small>`,
 *         lv,
 *         fx(b*(bull?1-r()*.1:1+r()*.1),Q[WR.u].d),
 *         `26-${String(((r()*12)|0)+1).padStart(2,'0')}`],
 *         on:`wrDetail('${n}','${c}',${p},'${lv}')`};
 *     }),'1.5fr .9fr .7fr 1fr .7fr'));
 * }
 * ```
 *
 * ⚠️ **PRNG 种子 = `类型 + 标的`**（如 `'牛证HSI'`）。
 * ⚠️ **PRNG 调用顺序**（每发行商 6 次）：
 *   1. `code`     ← `r()` #1
 *   2. `price`    ← `r()` #2
 *   3. `leverage` ← `r()` #3
 *   4. `changePct`← `r()` #4（在「现价」单元格里）
 *   5. `strike`   ← `r()` #5
 *   6. `expiry`   ← `r()` #6
 *
 * ⚠️ 单元格样式：
 *   - 名称 = 名称 + `<small>` 代码（普通文本 400）
 *   - 现价 = `<b class="num">` + `<small>` 涨跌幅（`<small>` 内是 `<b class="u|d">` → 700）
 *   - 杠杆 = 普通文本
 *   - 收回价/行使价 = 普通文本（`fx()` 结果，无 `<b>`）
 *   - 到期 = 普通文本
 *
 * ⚠️ `.seg` × 2 与 `.fcard` 都在 `.fbody` 内 → 必须放进 `ScrollView`。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme } from '../theme/ThemeContext';
import { NavBar } from '../components/ui';
import { SegRow, KeyValueRow, FCard } from '../components/forms';
import { Sheet, SheetButton } from '../components/sheet';
import { ScalePressable } from '../components/press';
import { useToast } from '../components/toast';
import { TblHead, TblRow, TblText, TblNum, TblBold, TblSub } from '../components/table';
import { ALL_QUOTES } from '../data/quotes';
import {
  buildWrList,
  WR_TYPES,
  WR_UNDERLYINGS,
  type WrType,
} from '../data/features';
import { fmtPercent } from '../utils/format';
import { isAuditMode } from '../utils/audit';
import * as api from '../api';
import type { ApiWarrant } from '../api/types';
import type { RootStackParamList } from '../navigation/routes';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TYPE_OPTIONS: { label: string; value: WrType }[] = WR_TYPES.map((t) => ({
  label: t,
  value: t,
}));

/** 前端轮证类型 → 后端 `GET /market/warrants?type=` */
const TYPE_TO_API: Record<WrType, 'bull' | 'bear' | 'call' | 'put'> = {
  牛证: 'bull',
  熊证: 'bear',
  认购证: 'call',
  认沽证: 'put',
};

/** 轮证列表项（后端 / 静态统一形状） */
interface WrRow {
  name: string;
  code: string;
  price: number;
  changePct: number;
  leverage: string;
  strike: number;
  expiry: string;
}

export function WarrantCenterScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors, fontScale, up, down } = useTheme();
  const { showToast } = useToast();

  const [type, setType] = useState<WrType>('牛证');
  const [underlying, setUnderlying] = useState('HSI');
  /** 选中的轮证（打开详情弹层） */
  const [selected, setSelected] = useState<WrRow | null>(null);
  const [qty, setQty] = useState('10000');

  const basePrice = ALL_QUOTES[underlying]?.p ?? 0;

  /**
   * ⚠️ **后端接入** —— 轮证列表（`GET /market/warrants`）。
   *
   * 后端实测返回真实轮证（恒生摩通牛A 61234，收回价 21500，到期 2026-11-28）。
   * 后端为空 ⇒ 回退原型静态 `buildWrList`。
   *
   * ⚠️ 审计模式跳过远端，避免污染静态基线。
   */
  const [remote, setRemote] = useState<ApiWarrant[]>([]);
  useEffect(() => {
    if (isAuditMode()) return;
    let alive = true;
    api.market.fetchWarrants(TYPE_TO_API[type], underlying).then(
      (r) => {
        if (alive) setRemote(r ?? []);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [type, underlying]);

  const list = useMemo<WrRow[]>(
    () =>
      remote.length
        ? remote
        : buildWrList(type, underlying, basePrice),
    [basePrice, remote, type, underlying],
  );

  /** 收回价 / 行使价列名 */
  const strikeLabel = /牛|熊/.test(type) ? '收回价' : '行使价';

  /** 表格列（原型 `--cols: 1.5fr .9fr .7fr 1fr .7fr`） */
  const COLS = [
    { flex: 1.5, title: '名称' },
    { flex: 0.9, title: '现价' },
    { flex: 0.7, title: '杠杆' },
    { flex: 1, title: strikeLabel },
    { flex: 0.7, title: '到期' },
  ];

  const submit = () => {
    if (!selected) return;
    showToast('委托已提交');
    setSelected(null);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
        <NavBar title="轮证中心" onBack={() => navigation.goBack()} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <SegRow options={TYPE_OPTIONS} value={type} onChange={setType} />
        <SegRow
          options={WR_UNDERLYINGS.map((u) => ({ label: u.label, value: u.code }))}
          value={underlying}
          onChange={setUnderlying}
        />

        <FCard>
          <TblHead cols={COLS} />
          {list.map((it) => {
            const c = it.changePct >= 0 ? up : down;
            return (
              <TblRow
                key={it.code}
                cols={COLS}
                onPress={() => {
                  setSelected(it);
                  setQty('10000');
                }}
              >
                {/* 名称 + `<small>` 代码 */}
                <View style={{ minWidth: 0 }}>
                  <TblText>{it.name}</TblText>
                  <TblSub>{it.code}</TblSub>
                </View>

                {/* `<b class="num">` + `<small>` 涨跌幅 */}
                <View style={{ minWidth: 0 }}>
                  <TblNum>{it.price.toFixed(3)}</TblNum>
                  <TblSub>
                    <Text style={{ color: c, fontWeight: '700' }}>
                      {fmtPercent(it.changePct)}
                    </Text>
                  </TblSub>
                </View>

                {/* 普通文本 */}
                <TblText>{it.leverage}</TblText>

                {/* 普通文本（`fx()` 结果 → 2 位小数） */}
                <TblText>{it.strike.toFixed(2)}</TblText>

                {/* 普通文本 */}
                <TblText>{it.expiry}</TblText>
              </TblRow>
            );
          })}
        </FCard>
      </ScrollView>

      {/* 详情弹层（对应原型 `wrDetail`） */}
      <Sheet
        visible={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ''}
        subtitle={
          selected
            ? `${selected.code} · 杠杆 ${selected.leverage} · ${type}`
            : undefined
        }
      >
        {selected ? (
          <>
            <KeyValueRow label="现价" value={selected.price.toFixed(3)} />
            <KeyValueRow label={strikeLabel} value={selected.strike.toFixed(3)} />
            <KeyValueRow label="每手" value="10,000 份" />
            <KeyValueRow label="到期日" value={selected.expiry} />

            <View style={[styles.qtyRow, { borderBottomColor: colors.line }]}>
              <Text style={{ color: colors.t1, fontSize: 16 * fontScale, width: 60 }}>数量</Text>
              <ScalePressable
                onPress={() => setQty(String(Math.max(0, (Number(qty) || 0) - 10000)))}
                scale={0.92}
                duration={100}
                style={[styles.stepBtn, { borderColor: colors.line }]}
              >
                <Text style={{ color: colors.t1, fontSize: 16 * fontScale }}>−</Text>
              </ScalePressable>
              <Text
                style={{
                  flex: 1,
                  textAlign: 'center',
                  color: colors.t1,
                  fontSize: 16 * fontScale,
                  fontVariant: ['tabular-nums'],
                  letterSpacing: 0.2,
                }}
              >
                {qty}
              </Text>
              <ScalePressable
                onPress={() => setQty(String((Number(qty) || 0) + 10000))}
                scale={0.92}
                duration={100}
                style={[styles.stepBtn, { borderColor: colors.line }]}
              >
                <Text style={{ color: colors.t1, fontSize: 16 * fontScale }}>+</Text>
              </ScalePressable>
            </View>

            <SheetButton label="确认买入" onPress={submit} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = {
  qtyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    height: 52,
    borderBottomWidth: 1,
    gap: 10,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
};
