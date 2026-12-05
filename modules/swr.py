import asyncio
import time


class Snapshot:
    def __init__(self, key, ttl, db=None):
        self.key = 'swr_' + key
        self.ttl = ttl
        self.db = db
        self.value = None
        self.updated = 0
        self.task = None
        self.lock = asyncio.Lock()
        self.generation = 0

    def invalidate(self):
        self.generation += 1
        self.updated = 0

    async def get(self, initial, refresh, force=False, *, warm_after: float | None = None):
        async with self.lock:
            if self.value is None:
                saved = self.db.get_setting(self.key) if self.db else None
                self.value = saved['value'] if saved else initial()
                self.updated = saved['ts'] if saved and not self.generation else 0
            # 没有可展示的初值时，首批读者共同等待首次填充。
            if self.value is None:
                force = True
            if not force:
                age = time.time() - self.updated
                if age < self.ttl and (warm_after is None or age < warm_after):
                    return self.value
            # 普通读者不等待预热；手动强刷可接续同一笔在途任务。
            if self.task is None or self.task.done():
                self.task = asyncio.create_task(self._refresh(refresh, not force, self.generation))
                self.task.add_done_callback(lambda task: None if task.cancelled() else task.exception())
            task = self.task
        return await asyncio.shield(task) if force else self.value

    async def _refresh(self, refresh, defer, generation):
        if defer:
            await asyncio.sleep(0.05)
        value = await refresh()
        stamp = time.time() if generation == self.generation else 0
        if self.db:
            self.db.set_setting(self.key, {'ts': stamp, 'value': value})
        self.value, self.updated = value, stamp
        return value
