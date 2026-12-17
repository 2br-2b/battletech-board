export function attachBoardInput(canvas, camera, redraw) {
  const pointers = new Map();
  let gesture = null;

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
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, localPoint(event));
    beginGesture();
    event.preventDefault();
  });

  canvas.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, localPoint(event));
    const active = [...pointers.values()];
    if (active.length >= 2) {
      if (gesture?.kind !== 'pinch') beginGesture();
      const center = midpoint(active[0], active[1]);
      const span = Math.hypot(active[0].x - active[1].x, active[0].y - active[1].y);
      camera.zoomAround(center, gesture.scale * span / Math.max(gesture.distance, 1), gesture.world);
    } else if (gesture?.kind === 'pan') {
      camera.panX = gesture.panX + active[0].x - gesture.point.x;
      camera.panY = gesture.panY + active[0].y - gesture.point.y;
    }
    redraw();
  });

  const finish = event => {
    pointers.delete(event.pointerId);
    beginGesture();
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
