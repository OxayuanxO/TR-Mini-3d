// Imported first by the scripts whose results are kept in the coordinates of the map itself: they see the tracks as drawn, without the
// correction from the aerial photographs (data/track-calibration.json), which is put on top each time the network is built.
process.env.UNCALIBRATED = '1';
