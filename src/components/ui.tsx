import React from 'react';
import { View, Text, Pressable, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { FONT_SIZE } from '../theme/tokens';

/* ------------------------------------------------------------------ *
 * 卡片区块 —— 对应原型 `.blk`
 * ------------------------------------------------------------------ */

export function Block({
  children,
  style,
  title,
  extra,
  onPress,
}: {
  children?: React.ReactNode;
  style?: ViewStyle;
  title?: string;
  extra?: React.ReactNode;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const body = (
    <>
      {(title || extra) && (
        <View style={s.secH}>
          {title ? <Text style={[s.secTitle, { color: colors.t1 }]}>{title}</Text> : <View />}
          {extra}
        </View>
      )}
      {children}
    </>
  );

  const container: ViewStyle = {
    backgroundColor: colors.card,
    marginTop: 8,
  };

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [container, pressed && { opacity: 0.85 }, style]}
      >
        {body}
      </Pressable>
    );
  }
  return <View style={[container, style]}>{body}</View>;
}

/* ------------------------------------------------------------------ *
 * 区块标题 —— 对应原型 `.sec-h`
 * ------------------------------------------------------------------ */

export function SectionHeader({
  title,
  extra,
  onPressExtra,
}: {
  title: string;
  extra?: string;
  onPressExtra?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={s.secH}>
      <View style={s.secTitleWrap}>
        <View style={[s.secBar, { backgroundColor: colors.ac }]} />
        <Text style={[s.secTitle, { color: colors.t1 }]}>{title}</Text>
      </View>
      {extra !== undefined && (
        <Pressable onPress={onPressExtra} hitSlop={8}>
          <Text style={[s.secExtra, { color: colors.t3 }]}>{extra}</Text>
        </Pressable>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 顶部标题栏 —— 对应原型 `.hd`
 * ------------------------------------------------------------------ */

export function Header({
  title,
  subtitle,
  right,
  left,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  left?: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[s.header, { backgroundColor: colors.card }]}>
      {left ? <View style={s.headerSide}>{left}</View> : null}
      <View style={s.headerCenter}>
        <Text style={[s.headerTitle, { color: colors.t1, fontSize: FONT_SIZE.titleLg * fontScale }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[s.headerSub, { color: colors.ac, fontSize: FONT_SIZE.caption * fontScale }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[s.headerSide, s.headerRight]}>{right}</View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 二级页返回栏 —— 对应原型 `.nav`
 * ------------------------------------------------------------------ */

export function NavBar({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[s.navBar, { backgroundColor: colors.card, borderBottomColor: colors.line }]}>
      <Pressable onPress={onBack} hitSlop={10} style={s.navSide}>
        {onBack ? <Text style={[s.navBack, { color: colors.t1 }]}>‹</Text> : null}
      </Pressable>
      <Text style={[s.navTitle, { color: colors.t1, fontSize: FONT_SIZE.title * fontScale }]}>
        {title}
      </Text>
      <View style={[s.navSide, s.navRight]}>{right}</View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 分段选择器 —— 对应原型 `.flt` / `.seg`
 * ------------------------------------------------------------------ */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={s.segRow}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[
              s.segItem,
              {
                backgroundColor: active ? colors.tint : 'transparent',
                borderColor: active ? colors.ac : 'transparent',
              },
            ]}
          >
            <Text
              style={[
                s.segText,
                { color: active ? colors.ac : colors.t3, fontSize: FONT_SIZE.body * fontScale },
              ]}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 顶部 Tab 条 —— 对应原型 `.tabs`
 * ------------------------------------------------------------------ */

export function TabBar({
  tabs,
  value,
  onChange,
  right,
}: {
  tabs: string[];
  value: string;
  onChange: (t: string) => void;
  right?: React.ReactNode;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={[s.tabsRow, { backgroundColor: colors.card }]}>
      <View style={s.tabsScroll}>
        {tabs.map((t) => {
          const active = t === value;
          return (
            <Pressable key={t} onPress={() => onChange(t)} style={s.tabItem}>
              <Text
                style={[
                  s.tabText,
                  {
                    color: active ? colors.t1 : colors.t3,
                    fontWeight: active ? '600' : '400',
                    fontSize: FONT_SIZE.title * fontScale,
                  },
                ]}
              >
                {t}
              </Text>
              {active && <View style={[s.tabIndicator, { backgroundColor: colors.ac }]} />}
            </Pressable>
          );
        })}
      </View>
      {right}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 按钮 —— 对应原型 `.btn-o` / `.btn-line`
 * ------------------------------------------------------------------ */

export function Button({
  label,
  onPress,
  variant = 'solid',
  disabled,
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'solid' | 'outline' | 'ghost';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const { colors, fontScale } = useTheme();
  const solidBg = disabled ? colors.line : colors.ac;
  const solidFg = disabled ? colors.t3 : colors.card;

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        s.btn,
        variant === 'solid' && { backgroundColor: solidBg },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.ac },
        variant === 'ghost' && {},
        pressed && !disabled && { opacity: 0.75 },
        style,
      ]}
    >
      <Text
        style={[
          s.btnText,
          {
            color: variant === 'solid' ? solidFg : colors.ac,
            fontSize: FONT_SIZE.bodyLg * fontScale,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ *
 * 列表行 —— 对应原型 `.srow`
 * ------------------------------------------------------------------ */

export function ListRow({
  children,
  onPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const base: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  };

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [base, pressed && { opacity: 0.7 }, style]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

/* ------------------------------------------------------------------ *
 * 空状态 —— 对应原型 `.empty`
 * ------------------------------------------------------------------ */

export function EmptyState({
  text,
  action,
  onAction,
}: {
  text: string;
  action?: string;
  onAction?: () => void;
}) {
  const { colors, fontScale } = useTheme();
  return (
    <View style={s.empty}>
      <Text style={[s.emptyText, { color: colors.t3, fontSize: FONT_SIZE.bodyLg * fontScale }]}>
        {text}
      </Text>
      {action ? (
        <Button
          label={action}
          onPress={onAction}
          variant="outline"
          style={{ marginTop: 24, paddingHorizontal: 32, paddingVertical: 8 }}
        />
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * 样式
 * ------------------------------------------------------------------ */

const s = StyleSheet.create({
  secH: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  secTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  secBar: {
    width: 3,
    borderRadius: 2,
    height: 16,
    marginRight: 9,
  },
  secTitle: {
    fontSize: FONT_SIZE.title,
    fontWeight: '600',
  },
  secExtra: {
    fontSize: FONT_SIZE.caption,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
    minHeight: 50,
  },
  headerSide: {
    minWidth: 40,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerRight: {
    justifyContent: 'flex-end',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontWeight: '600',
  },
  headerSub: {
    marginTop: 1,
  },

  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navSide: {
    width: 44,
    justifyContent: 'center',
  },
  navRight: {
    alignItems: 'flex-end',
  },
  navTitle: {
    flex: 1,
    textAlign: 'center',
    fontWeight: '600',
  },
  navBack: {
    fontSize: 30,
    lineHeight: 34,
    marginTop: -4,
  },

  segRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  segItem: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 3,
    borderWidth: 1,
    marginRight: 10,
  },
  segText: {
    fontSize: FONT_SIZE.bodyLg,
  },

  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabsScroll: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 16,
  },
  tabItem: {
    marginRight: 22,
    height: 46,
    justifyContent: 'center',
  },
  tabText: {
    lineHeight: 42,
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 4,
    alignSelf: 'center',
    width: 24,
    height: 3,
    borderRadius: 2,
  },

  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 18,
  },
  btnText: {
    fontWeight: '500',
  },

  empty: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingBottom: 80,
  },
  emptyText: {
    fontSize: FONT_SIZE.bodyLg,
  },
});
