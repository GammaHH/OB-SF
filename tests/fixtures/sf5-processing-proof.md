# Processing proof fixture provenance

The compact fixture in `tests/minecraft-vanilla-pipeline/sf5-processing-proof.test.cjs`
models SF5 v5.3.3 source commit `3d284a62778991708f69274e4830c464e4aa8589`,
Freezer.java:51: one water bucket produces one empty bucket and one ice.
Literal duration is 2, converted to 4 processing ticks before division by machine speed.
Speeds 1, 2 and 3 exercise the observed integer truncation boundary.

The class and registration paths are deliberately synthetic. This fixture tests
the comparison contract. It does not attest to a Minecraft server observation.
Raw stacks, serialized bytes, third-party JARs and live snapshots are excluded.
