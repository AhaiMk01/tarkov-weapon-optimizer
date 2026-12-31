/**
 * How much a light theme lifts the shadows of weapon and part pictures: 0 shows the file as it is, 1 is light, 2 medium, 3 strong.
 * Above 3, bare metal turns to haze and wood to orange.
 */
export const PICTURE_LIFT = 2

/** The share of the lift a pixel gets, for brightness 0 to 1: all of it in black, almost none from the midtones up. */
export const LIFT_BY_BRIGHTNESS = Array.from({ length: 33 }, (_, i) => (1 - i / 32) ** 5)
