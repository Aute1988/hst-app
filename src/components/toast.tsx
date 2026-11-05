/**
 * 轻量 Toast —— 对应原型 `.toast`
 *
 * 通过 Provider 提供 `showToast(msg)`，全局任意位置调用。
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Text, StyleSheet, Animated } from 'react-native';

interface ToastCtx {
  showToast: (msg: string, duration?: number) => void;
}

const Ctx = createContext<ToastCtx>({ showToast: () => {} });

export function useToast() {
  return useContext(Ctx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  // Animated.Value 用惰性 state 初始化，避免在渲染期访问 ref
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, duration = 1800) => {
      setMsg(text);
      if (timer.current) clearTimeout(timer.current);
      opacity.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }).start(() => setMsg(null));
      }, duration);
    },
    [opacity],
  );

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (
    <Ctx.Provider value={{ showToast }}>
      {children}
      {msg ? (
        <Animated.View
          style={[s.wrap, { opacity }]}
          pointerEvents="none"
        >
          {/* 原型 `.toast { transform: translate(-50%,-50%); transition:.2s }` */}
          <Animated.View
            style={[
              s.box,
              {
                transform: [
                  {
                    scale: opacity.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.92, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <Text style={s.text}>{msg}</Text>
          </Animated.View>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '45%',
    alignItems: 'center',
  },
  box: {
    maxWidth: '80%',
    backgroundColor: 'rgba(0,0,0,0.78)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  text: { color: '#FFFFFF', fontSize: 15, textAlign: 'center' },
});
