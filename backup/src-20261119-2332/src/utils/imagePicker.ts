/**
 * 图片选择 / 拍摄工具（相机 + 相册权限）
 *
 * 基于 `expo-image-picker`：
 *   - `launchCameraAsync`   → 拍照（需要相机权限）
 *   - `launchImageLibraryAsync` → 从相册选（需要相册读取权限）
 *
 * ⚠️ 权限说明已在 `app.json` 中声明：
 *   - iOS：`NSCameraUsageDescription` / `NSPhotoLibraryUsageDescription`
 *   - Android：`CAMERA` / `READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE`
 *
 * 原型里没有对应实现（原型是纯演示态，点一下即视为已上传），
 * RN 侧接上真实选图，**UI 交互仍与原型一致**（虚线框 → ✓ 已上传）。
 */
import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/** 选图结果 */
export interface PickedImage {
  /** 本地 uri（RN 可直接用于 `<Image source={{ uri }} />`） */
  uri: string;
  /** 文件名（若系统返回） */
  fileName?: string;
  /** 宽（px） */
  width?: number;
  /** 高（px） */
  height?: number;
}

/** 统一图片处理参数 —— 单张、不允许编辑、压缩 */
const MEDIA_OPTIONS: ImagePicker.MediaTypeOptions = ImagePicker.MediaTypeOptions.Images;

const COMMON_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: MEDIA_OPTIONS,
  allowsEditing: false,
  allowsMultipleSelection: false,
  quality: 0.7,
};

/**
 * 拍照。
 * @returns 选中的图片；用户取消 / 无权限时返回 `null`
 */
export async function pickFromCamera(): Promise<PickedImage | null> {
  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        '需要相机权限',
        '请在系统设置中允许华盛通使用相机，以便拍摄凭证照片。',
      );
      return null;
    }
    const res = await ImagePicker.launchCameraAsync({
      ...COMMON_OPTIONS,
      cameraType: ImagePicker.CameraType.back,
    });
    if (res.canceled || !res.assets?.length) return null;
    const a = res.assets[0];
    return { uri: a.uri, fileName: a.fileName ?? undefined, width: a.width, height: a.height };
  } catch {
    return null;
  }
}

/**
 * 从相册选择。
 * @returns 选中的图片；用户取消 / 无权限时返回 `null`
 */
export async function pickFromLibrary(): Promise<PickedImage | null> {
  try {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        '需要相册权限',
        '请在系统设置中允许华盛通访问相册，以便选择凭证照片。',
      );
      return null;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      ...COMMON_OPTIONS,
      selectionLimit: 1,
    });
    if (res.canceled || !res.assets?.length) return null;
    const a = res.assets[0];
    return { uri: a.uri, fileName: a.fileName ?? undefined, width: a.width, height: a.height };
  } catch {
    return null;
  }
}

/**
 * 弹窗让用户在「拍照」与「从相册选择」之间二选一。
 *
 * ⚠️ Web 端 `expo-image-picker` 会退化为文件选择框，
 *    故 Web 上直接走「从相册选择」（`<input type="file">`）。
 *
 * @param onPicked 选图成功回调
 * @param onCancel 用户取消 / 未选图时的回调（用于提示）
 */
export function chooseImageSource(
  onPicked: (img: PickedImage) => void,
  onCancel?: () => void,
): void {
  if (Platform.OS === 'web') {
    void pickFromLibrary().then((img) => {
      if (img) onPicked(img);
      else onCancel?.();
    });
    return;
  }

  Alert.alert('选择照片', '请选择凭证照片的来源', [
    {
      text: '拍照',
      onPress: () =>
        void pickFromCamera().then((img) => {
          if (img) onPicked(img);
          else onCancel?.();
        }),
    },
    {
      text: '从相册选择',
      onPress: () =>
        void pickFromLibrary().then((img) => {
          if (img) onPicked(img);
          else onCancel?.();
        }),
    },
    { text: '取消', style: 'cancel', onPress: () => onCancel?.() },
  ]);
}
