/** Programs with no `drain channel` clause whose own names are its words, and showers written without it, in every
 *  placement and turned. Each compiled before the clause existed. */

const plan = (body: string): string => `plan "Names" {\n  units mm\n  ${body}\n}\n`;
const room = "room id=r at (0,0) size 4000x4000 uses bath\n  walls from rooms exterior 200 partition 100\n  ";

export const SHOWER_DRAIN_NAMES: Readonly<Record<string, string>> = {
  "bindings drain, channel and length in every clause": plan(
    "let drain = 600 let channel = 900 let length = 1400\n  furniture shower at (drain,channel) size channel x length clear front drain\n  furniture wc at (length,drain) size 400x700",
  ),
  "bindings drain and channel set after a shower": plan(
    "let drain = 100 let channel = 200\n  furniture shower at (0,0) size 900x900\n  drain = 2000\n  furniture wc at (drain,channel)\n  channel = drain",
  ),
  "ids drain, channel and top": plan(
    "room id=drain at (0,0) size 4000x4000\n  furniture shower id=channel at (100,100) size 1000x1400 in drain\n  furniture wc id=top at (2000,100)",
  ),
  "kinds drain and channel": plan(
    'furniture drain at (0,0) size 600x600 label "D"\n  furniture channel at (1000,0) size 600x600\n  furniture shower at (0,2000) size 900x900 clear front 900 allow drain allow channel',
  ),
  "component drain called after a shower": plan(
    "component drain(channel) { furniture shower at (channel,0) size 900x900 }\n  furniture shower at (0,3000) size 900x1200 rotate 90\n  drain(2000)\n  place drain(0) as channel at (0,6000) rotate 90 mirror x",
  ),
  "a shower in every placement": plan(
    `${room}furniture shower id=a in r anchor bottom flush\n  furniture shower id=b in r centered size 900x1200 mirror\n  furniture shower id=c against r.left offset 1000\n  furniture shower id=d at (2900,2500) size 900x900 in r\n  legend all`,
  ),
  "a shower in inches": plan("furniture shower at (4in,4in) size 36in x 48in"),
};
