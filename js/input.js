export function attachBoardInput(canvas, camera, redraw, handlers = {}) {
  const pointers = new Map();
  const starts = new Map();
  let gesture = null;
  let editPointer = null;
  let pinchOccurred = false;

  function localPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function beginGesture() {
    const active = [...pointers.values()];
    if (active.length >= 2) {
      const center = midpoint(active[0], active[1]);
      gesture = { kind: 'pinch', center, distance: Math.hypot(active[0].x - active[1].x, active[0].y - active[1].y), scale: camera.scale, world: camera.screenToWorld(center) };
    } else if (active.length === 1) {
      gesture = { kind: 'pan', point: active[0], panX: camera.panX, panY: camera.panY };
    }
  }

  canvas.addEventListener('pointerdown', event => {
    const point = localPoint(event);
    const hex = handlers.toHex?.(point);
    const allowEdit = handlers.shouldEdit?.(event, hex, point) ?? false;
    if (event.button !== undefined && event.button !== 0 && !allowEdit) return;
    if (allowEdit && (event.button ?? 0) === 0) {
      canvas.setPointerCapture(event.pointerId);
      editPointer = event.pointerId;
      handlers.onStart?.(hex, point, event);
      event.preventDefault();
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.size > 0) pinchOccurred = true;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point);
    starts.set(event.pointerId, { point, hex });
    beginGesture();
    event.preventDefault();
  });

  canvas.addEventListener('pointermove', event => {
    if (editPointer === event.pointerId) {
      const point = localPoint(event);
      handlers.onMove?.(handlers.toHex?.(point), camera.screenToWorld(point));
      event.preventDefault();
      return;
    }
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, localPoint(event));
    const initial = starts.get(event.pointerId);
    if (initial && Math.hypot(initial.point.x - localPoint(event).x, initial.point.y - localPoint(event).y) > 5) initial.moved = true;
    const active = [...pointers.values()];
    if (active.length >= 2) pinchOccurred = true;
    if (active.length >= 2) {
      if (gesture?.kind !== 'pinch') beginGesture();
      const center = midpoint(active[0], active[1]);
      const span = Math.hypot(active[0].x - active[1].x, active[0].y - active[1].y);
      camera.zoomAround(center, gesture.scale * span / Math.max(gesture.distance, 1), gesture.world);
    } else if (gesture?.kind === 'pan') {
      camera.autoFit = false;
      camera.panX = gesture.panX + active[0].x - gesture.point.x;
      camera.panY = gesture.panY + active[0].y - gesture.point.y;
    }
    redraw();
  });

  const finish = event => {
    if (editPointer === event.pointerId) {
      editPointer = null;
      handlers.onEnd?.(handlers.toHex?.(localPoint(event)));
      redraw();
      return;
    }
    const initial = starts.get(event.pointerId);
    if (event.type === 'pointerup' && !pinchOccurred && initial && !initial.moved) handlers.onTap?.(initial.hex, localPoint(event), event);
    pointers.delete(event.pointerId);
    starts.delete(event.pointerId);
    beginGesture();
    if (!pointers.size) pinchOccurred = false;
    redraw();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const point = localPoint(event);
    const world = camera.screenToWorld(point);
    camera.zoomAround(point, camera.scale * Math.exp(-event.deltaY * 0.001), world);
    redraw();
  }, { passive: false });
}
