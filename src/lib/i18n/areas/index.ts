// Catalog parts per screen group. en.ts and de.ts merge them. Each part owns the key prefix of its name.
import * as cfg from "./cfg";
import * as session from "./session";
import * as views from "./views";
import * as search from "./search";
import * as space from "./space";
import * as calls from "./calls";
import * as dialog from "./dialog";
import * as media from "./media";
import * as notice from "./notice";
import * as tray from "./tray";
import * as util from "./util";
import * as logic from "./logic";
import * as callx from "./callx";
import * as misc from "./misc";

export const areas = { cfg, session, views, search, space, calls, dialog, media, notice, util, tray, logic, callx, misc } as const;
