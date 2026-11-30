# ObraMétrica — hybrid CAD/CNN review workspace

This directory contains the tested frontend source for the local hybrid measurement pilot. The existing GitHub Pages application is unchanged. This workspace is **not a standalone static website**: it needs the FastAPI endpoints `/api/roles`, `/api/analyze` and `/api/edit` served from the same origin by the private backend.

## Features

- Layer-role overrides and structural CAD preprocessing, with native annotation recognition.
- Door-opening boundary proposals, CAD-first preservation of reliable space candidates and a separate CNN overlay.
- Editable room polygons: split, merge, move vertices, draw, rename, remove and undo.
- Explicit scale confirmation, area/perimeter recalculation, overlap checks and review status.
- Local JSON project export and reviewed quantity CSV export.

## Run the tested pilot

The full backend, model-training/evaluation scripts and tests are in the [private ObraMetrica-ML repository, review_pilot directory](https://github.com/jayjayanton/ObraMetrica-ML/tree/250644e85c29210363d97893496bea6cdd8dac70/review_pilot). Authorized maintainers can follow its README, supply the privately stored trained checkpoint, install dependencies, and run `python server.py`. Use the interface served at `http://127.0.0.1:8765`. This is a local trusted-user pilot, not a public backend deployment.

No real customer drawings, derived project geometries, private evaluation records, credentials or trained model weights are included in this public repository. The current pilot supports one modelspace DXF floor at a time. DWG conversion, independent generalization testing, production security and deployment are outstanding. Native CAD labels are not raster OCR. Measurements require scale and boundary review; automatic results are not certified.

The source in `static/index.html` is identical to the interface in the private backend snapshot above. Keep both copies synchronized until the application has a production API integration.
