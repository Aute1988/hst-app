/**
 * 上传框（虚线框）—— 通用组件
 *
 * 样式来源：`src/screens/OpenAccountScreen.tsx` 的身份证上传框
 * （原型 `组件/开户/31_开户步骤1·实名认证.html` L1941-1942）：
 *
 *   原型 L304：`.upl div{ border:1.5px dashed #ddd; color:#999; background:#fafafa }`
 *   原型 L305：`.upl div.ok{ border-color:var(--down); color:var(--down); background:#F2FBF6 }`
 *
 * ⚠️ 已接入**真实的相机 / 相册选图**（`expo-image-picker`）：
 *   点击上传框 → 弹窗选择「拍照」或「从相册选择」→ 选中原图预览。
 *   未选择图片时不改变状态（保持原型「未上传」视觉）。
 */
import React from 'react';
import { Text, StyleSheet, Image } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { ScalePressable } from './press';

export function UploadBox({
  label,
  done,
  onPress,
  /** 已上传时显示的文案（默认 `已上传{label}`） */
  doneText,
  /** 未上传时显示的文案（默认 `{label}`） */
  placeholder,
  /** 已上传图片的本地 uri（传入则显示缩略图） */
  imageUri,
  style,
}: {
  label: string;
  /** 是否已上传 */
  done: boolean;
  onPress: () => void;
  doneText?: string;
  placeholder?: string;
  imageUri?: string | null;
  style?: object;
}) {
  const { colors, fontScale, down } = useTheme();
  return (
    <ScalePressable
      onPress={onPress}
      scale={0.96}
      duration={100}
      style={[
        st.uploadBox,
        {
          /**
           * 原型 L304：`.upl div{ border:1.5px dashed #ddd; color:#999; background:#fafafa }`
           * 原型 L305：`.upl div.ok{ border-color:var(--down); color:var(--down); background:#F2FBF6 }`
           */
          borderColor: done ? down : '#DDDDDD',
          backgroundColor: done
            ? colors.isDark
              ? 'rgba(11,122,75,0.16)'
              : '#F2FBF6'
            : colors.isDark
              ? '#121B30'
              : '#FAFAFA',
        },
        style,
      ]}
    >
      {done && imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={st.preview}
          resizeMode="cover"
          accessibilityLabel={`${label}预览`}
        />
      ) : (
        <>
          <Text style={{ color: done ? down : '#999999', fontSize: 22 }}>
            {done ? '✓' : '＋'}
          </Text>
          <Text
            style={{
              color: done ? down : '#999999',
              fontSize: 13 * fontScale,
              textAlign: 'center',
              marginTop: 6,
            }}
          >
            {done ? (doneText ?? `已上传${label}`) : (placeholder ?? label)}
          </Text>
        </>
      )}
    </ScalePressable>
  );
}

const st = StyleSheet.create({
  /** 原型 L303：`.upl{ display:flex; gap:12px; padding:16px }` */
  uploadBox: {
    flex: 1,
    height: 110,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  /** 已上传图片缩略图 */
  preview: { width: '100%', height: '100%' },
});
