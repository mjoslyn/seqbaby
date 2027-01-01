/* SPDX-License-Identifier: MPL-2.0
 * seqbaby's FM-1 firmware: this app's half of the contract with fm1-base
 * (device/unity.c, host/plat_host.c). */
#pragma once
#include <stdint.h>
#include "plat.h"
#include "proto.h"

#define APP_NAME "SEQBABY"
#define APP_SPLASH_RGB RGB(255, 184, 70)
#define APP_BLOCK 256u                   /* frames per audio block: 5.8 ms at 44.1 kHz */
#define APP_TOUCH                        /* velocity and pressure from the keys (lib/touch.h) */
#define APP_SYSEX                        /* seqbaby's frames: the LEDs and the screen */
#define APP_USB_ROUTE                    /* the computer's audio is ours to play: the studio's cue, in the
                                          * headphones at the level it was sent, whatever MASTER says (the pot is
                                          * the studio's track volume, not this output's) */
int app_sysex(const uint8_t *p, uint32_t n);

/* the store: nothing of ours is kept; the panel calibration is the platform's */
enum { OBJ_SQ, OBJ_PANEL, OBJ_BLE, OBJ_NOBJ };      /* (OBJ_BLE: the radio's address, the platform's too) */
#define APP_STORE_MAP {0xFC000u, 0xDC000u, 0xDE000u}

/* the contract: the platform calls these */
void app_init(void);
void app_render(int32_t *lr, uint32_t n, uint32_t master_q12);
void app_panic(void);
void app_ui_init(void);
void app_frame(void);
void app_input_only(void);
void app_say(const char *a, const char *b);

/* the host simulator's checks (expect host, steps, head, page, knobN, slots) */
#define APP_HOST_EXPECT
int app_expect(const char *what, int *got);
#define APP_HOST_CMD                     /* blex F0 .. F7: a frame in over Bluetooth, as the radio hands it over */
int app_host_cmd(const char *cmd, const char *a, const char *b, const char *c, const char *d);
