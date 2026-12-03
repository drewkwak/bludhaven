# Statue of Liberty contours

`apps/web/src/features/money/statue.bin` is the donate page's hologram of the statue: the scan
below cut into 230 horizontal contour lines by `slice.ts`, simplified to 5 cm and stored as Int16
centimetres (about 60 KB).

Source: "Statue Of Liberty Bronze Model"
(https://sketchfab.com/3d-models/statue-of-liberty-bronze-model-5b9aa58d51624f01b9009b52379bf18a) <!-- secrets-allow: public model id -->
by jerryfisher (https://sketchfab.com/jerryfisher), licensed under CC BY 4.0
(http://creativecommons.org/licenses/by/4.0/). The donate page credits it under the hologram.
The scan is not kept in the repository.

To rebuild, download the glTF version, unzip it, and run:

    bun scripts/liberty/slice.ts <folder>/scene.gltf apps/web/src/features/money/statue.bin
