/* SPDX-License-Identifier: MPL-2.0
 * The hexop in the FM-1: seqbaby's six-operator FM voice (public/js/hexop.js),
 * ported to C. hexop.c is the port and says what differs. */
#pragma once
#include <stdint.h>

#define HX_VOICES      8u
#define HX_PATCH_BYTES 124u              /* proto.h's SQ_PATCH_BYTES: a patch on the wire */
#define HX_ALL_OFF     255u              /* hx_post's note for "every note off" */

void hx_init(void);
/* main loop */
void hx_patch(const uint8_t *b);         /* HX_PATCH_BYTES of a patch; taken at the next block */
void hx_post(uint32_t note, uint32_t vel);   /* a note for the render to play: vel 0 lets it go */
uint32_t hx_voices(void);                /* how many are sounding */
uint32_t hx_npreset(void);               /* the built-in voices (hexop_tables.h) */
const char *hx_preset_name(uint32_t i);
void hx_preset(uint32_t i);
/* the render */
void hx_note_on(uint32_t note, uint32_t vel);
void hx_note_off(uint32_t note);
void hx_all_off(void);
void hx_render(float *out, uint32_t n);  /* mono, inside +-1 */
