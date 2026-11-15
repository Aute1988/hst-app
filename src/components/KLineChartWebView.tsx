import React, { useRef, useEffect, useCallback } from 'react';
import { View } from 'react-native';
import WebView from 'react-native-webview';
import type { KlinePoint } from '@/hooks/useRemoteData';

interface KLineChartWebViewProps {
  code: string;
  period: string;
  bars: KlinePoint[];
  height?: number;
  width?: string | number;
}

export const KLineChartWebView: React.FC<KLineChartWebViewProps> = ({
  code,
  period,
  bars,
  height = 300,
  width = '100%',
}) => {
  const webViewRef = useRef<WebView>(null);

  // 转换数据格式给 lightweight-charts
  const getCandleData = useCallback(() => {
    if (!bars.length) return { candles: [], volumes: [] };

    const candles = bars.map((b) => ({
      time: Math.floor((b.t ?? 0) / 1000), // 转为秒级时间戳
      open: b.o,
      high: b.h,
      low: b.l,
      close: b.c,
    }));

    const volumes = bars.map((b) => ({
      time: Math.floor((b.t ?? 0) / 1000),
      value: b.v ?? 0,
      color: b.c >= b.o ? '#ef5350' : '#26a69a',
    }));

    return { candles, volumes };
  }, [bars]);

  // 当数据变化时，发送给 WebView
  useEffect(() => {
    if (webViewRef.current && bars.length > 0) {
      const data = getCandleData();
      const message = JSON.stringify({
        type: 'setData',
        data,
      });

      webViewRef.current.postMessage(message);
    }
  }, [bars, getCandleData]);

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>K线图</title>
      <script src="https://unpkg.com/lightweight-charts@4/dist/lightweight-charts.production.js"></script>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #fff; }
        #chart { width: 100%; height: 100vh; }
      </style>
    </head>
    <body>
      <div id="chart"></div>
      <script>
        const chartContainer = document.getElementById('chart');
        const chart = LightweightCharts.createChart(chartContainer, {
          layout: { textColor: '#333', background: { color: '#fff' } },
          timeScale: { timeVisible: true, secondsVisible: false },
          rightPriceScale: { visible: true },
        });

        const candlestickSeries = chart.addCandlestickSeries({
          upColor: '#ef5350',
          downColor: '#26a69a',
          borderUpColor: '#ef5350',
          borderDownColor: '#26a69a',
          wickUpColor: '#ef5350',
          wickDownColor: '#26a69a',
        });

        const volumeSeries = chart.addHistogramSeries({
          color: '#26a69a',
          priceFormat: { type: 'volume' },
          priceScaleId: '',
        });

        chart.priceScale('').applyOptions({
          scaleMargins: { top: 0.7, bottom: 0 },
        });

        window.addEventListener('message', (event) => {
          try {
            const message = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            if (message.type === 'setData') {
              const { candles, volumes } = message.data;
              candlestickSeries.setData(candles);
              volumeSeries.setData(volumes);
              chart.timeScale().fitContent();
            }
          } catch (e) {
            console.error('WebView message error:', e);
          }
        });

        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
        }
      </script>
    </body>
    </html>
  `;

  return (
    <View style={{ width, height }}>
      <WebView
        ref={webViewRef as any}
        source={{ html: htmlContent }}
        style={{ flex: 1 }}
        scrollEnabled={false}
        originWhitelist={['*']}
        onMessage={(event: any) => {
          try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg.type === 'ready') {
              // WebView 已准备好，发送初始数据
              const data = getCandleData();
              webViewRef.current?.postMessage(
                JSON.stringify({
                  type: 'setData',
                  data,
                })
              );
            }
          } catch (e) {
            console.error('Message parse error:', e);
          }
        }}
      />
    </View>
  );
};
