import { useEffect, useRef, type DependencyList } from "react";
import { echarts } from "./echarts";
import type { EChartsCoreOption } from "echarts/core";
import type { SeriesOption } from "echarts";

/** 挂载/更新 echarts 实例的通用 Hook；容器可见且尺寸变化时自适应 */
export function useChart(
  option: EChartsCoreOption,
  deps: DependencyList,
  onPointClick?: (index: number) => void,
) {
  const ref = useRef<HTMLDivElement>(null);
  const clickHandler = useRef(onPointClick);
  useEffect(() => {
    clickHandler.current = onPointClick;
  }, [onPointClick]);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let chart: ReturnType<typeof echarts.init> | undefined;
    const isVisible = (): boolean => container.clientWidth > 0 && container.clientHeight > 0;
    const createChart = () => {
      if (!isVisible()) return undefined;
      const next = echarts.init(container);
      next.on("click", "series", (event) => {
        if ("dataIndex" in event && typeof event.dataIndex === "number") {
          clickHandler.current?.(event.dataIndex);
        }
      });
      if (motion.matches) {
        const reduceSeries = (series: SeriesOption): SeriesOption =>
          series.type === "graph"
            ? { ...series, animation: false, force: { ...series.force, layoutAnimation: false } }
            : { ...series, animation: false };
        const series = option.series as SeriesOption | SeriesOption[] | undefined;
        next.setOption({
          ...option,
          animation: false,
          ...(series === undefined
            ? {}
            : { series: Array.isArray(series) ? series.map(reduceSeries) : reduceSeries(series) }),
        });
      } else {
        next.setOption(option);
      }
      return next;
    };
    const initIfVisible = () => {
      if (chart === undefined) chart = createChart();
    };
    initIfVisible();
    const onMotionChange = () => {
      chart?.dispose();
      chart = undefined;
      initIfVisible();
    };
    motion.addEventListener("change", onMotionChange);
    const onWindowResize = () => chart?.resize();
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(([entry]) => {
            if ((entry?.contentRect.width ?? 0) <= 0 || (entry?.contentRect.height ?? 0) <= 0) {
              return;
            }
            if (chart === undefined) initIfVisible();
            else chart.resize();
          });
    if (observer === undefined) window.addEventListener("resize", onWindowResize);
    else observer.observe(container);
    return () => {
      motion.removeEventListener("change", onMotionChange);
      observer?.disconnect();
      window.removeEventListener("resize", onWindowResize);
      chart?.dispose();
    };
  }, deps);

  return ref;
}
