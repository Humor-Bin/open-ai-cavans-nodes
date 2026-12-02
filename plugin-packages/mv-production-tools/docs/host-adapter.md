# Web Adapter

The trusted React renderer adapter is maintained at:

```text
web/src/extensions/mv-production-tools/
```

It remains inside the Web package so Bun and Vite resolve React, Ant Design and Lucide from the same dependency graph. The backend module, manifest, tests, and operator documentation remain in this independent plugin package.
