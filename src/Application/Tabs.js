"use strict";

const
   $           = require ("jquery"),
   electron    = require ("electron"),
   DataStorage = require ("./DataStorage"),
   url         = require ("url"),
   path        = require ("path"),
   fs          = require ("fs"),
   md5         = require ("md5"),
   _           = require ("./GetText");

require ("electron-tabs");
require ("./CSS");

class Tabs
{
   // Construction

   config = new DataStorage (localStorage, "Sunrize.Application.");

   // Most icons from https://github.com/jesseweed/seti-ui.

   icons = new Map ([
      ["DEFAULT", "../images/seti/default.svg"],
      ["OTHERS", "../images/seti/others.svg"],
      ["XML", "../images/seti/html.svg"],
      ["VRML", "../images/seti/vrml.svg"],
      ["JSON", "../images/seti/json.svg"],
      ["GLTF", "../images/seti/json.svg"],
      ["SPZ", "../images/seti/spz.svg"],
      ["OBJ", "../images/seti/obj.svg"],
      ["STL", "../images/seti/stl.svg"],
      ["PLY", "../images/seti/ply.svg"],
      ["SOG", "../images/seti/sog.svg"],
      ["IMAGE", "../images/seti/image.svg"],
      ["AUDIO", "../images/seti/audio.svg"],
      ["VIDEO", "../images/seti/video.svg"],
      ["SVG", "../images/seti/svg.svg"],
   ]);

   scrollOptions = { behavior: "instant", inline: "center", container: "nearest" };

   constructor ()
   {
      this .config .setDefaultValues ({
         openTabs: [ ],
         closedTabs: [ ],
         scrollLeft: 0,
      });

      electron .ipcRenderer .send ("locale", _.locale);

      // Get TabGroup

      this .tabs = $("tab-group") .get (0);

      // Create Buttons

      this .buttons = new Buttons (this .tabs, $(this .tabs .shadowRoot) .find (".etabs .buttons"));

      // Connect to TabGroup Events

      this .tabs .on ("tab-active", tab =>
      {
         electron .ipcRenderer .send ("title", tab .getTitle ());
         electron .ipcRenderer .send ("current-file", tab .url);

         tab .initialized = true;

         this .activateTab (tab);
         this .saveTabs ();
      });

      this .tabs .on ("tab-removed", () => this .saveTabs ());

      // Actions

      electron .ipcRenderer .on ("tabs-menu", (event, key, ... args) => this [key] (... args));

      electron .ipcRenderer .on ("open-files",     (event, urls) => this .openTabs (urls));
      electron .ipcRenderer .on ("reload"        , () => this .reloadTab ());
      electron .ipcRenderer .on ("save-file-as",   (event, filePath) => this .saveFileAs (filePath));
      electron .ipcRenderer .on ("save-all-files", () => this .saveAllFiles ());
      electron .ipcRenderer .on ("close-tab",      () => this .tabs .getActiveTab () ?.close (true));
      electron .ipcRenderer .on ("close-all-tabs", () => this .closeAllTabs ());
      electron .ipcRenderer .on ("quit",           () => this .quit ());

      electron .ipcRenderer .on ("toggle-developer-tools", () => this .tabs .getActiveTab () .webview .openDevTools ());

      $(window) .on ("beforeunload", () => this .close ());

      // Forward Actions

      this .forwardToAllTabs ("browser-update");
      this .forwardToAllTabs ("auto-save");
      this .forwardToActiveTab ("export-as");

      this .forwardToActiveTab ("save-file");
      this .forwardToActiveTab ("save-copy-as");
      this .forwardToActiveTab ("scene-properties");

      this .forwardToActiveTab ("undo");
      this .forwardToActiveTab ("redo");
      this .forwardToActiveTab ("delete");

      this .forwardToActiveTab ("select-all");
      this .forwardToActiveTab ("deselect-all");
      this .forwardToActiveTab ("hide-unselected-objects");
      this .forwardToActiveTab ("show-selected-objects");
      this .forwardToActiveTab ("show-all-objects");
      this .forwardToActiveTab ("transform-to-zero");
      this .forwardToActiveTab ("remove-empty-groups");

      this .forwardToActiveTab ("toggle-sidebar");
      this .forwardToActiveTab ("toggle-footer");
      this .forwardToAllTabs ("expand-extern-proto-declarations");
      this .forwardToAllTabs ("expand-prototype-instances");
      this .forwardToAllTabs ("expand-inline-nodes");

      this .forwardToActiveTab ("primitive-quality");
      this .forwardToActiveTab ("texture-quality");
      this .forwardToActiveTab ("text-compression");
      this .forwardToActiveTab ("color-space");
      this .forwardToActiveTab ("tone-mapping");
      this .forwardToActiveTab ("order-independent-transparency");
      this .forwardToActiveTab ("logarithmic-depth-buffer");
      this .forwardToActiveTab ("display-rubberband");
      this .forwardToActiveTab ("display-timings");
      this .forwardToActiveTab ("show-library");

      this .forwardToActiveTab ("browser-frame");
      this .forwardToActiveTab ("grid-tool");
      this .forwardToActiveTab ("grid-options");
      this .forwardToActiveTab ("activate-snap-target");
      this .forwardToActiveTab ("activate-snap-source");
      this .forwardToActiveTab ("center-snap-target-in-selection");
      this .forwardToActiveTab ("move-selection-to-snap-target");
      this .forwardToActiveTab ("move-selection-center-to-snap-target");

      this .forwardToActiveTab ("document");
      this .forwardToActiveTab ("node-list");
      this .forwardToActiveTab ("script-editor");
      this .forwardToActiveTab ("animation-members-list");
      this .forwardToActiveTab ("route-graph");
      this .forwardToActiveTab ("outline-editor");
      this .forwardToActiveTab ("context-menu-will-close");
      this .forwardToActiveTab ("download-item");

      // Restore tabs.
      this .restoreTabs (this .config .activeTab);
   }

   // Tab handling

   restoreTabs (activeTab)
   {
      const openTabs = this .config .openTabs .filter (fileURL =>
      {
         if (!fileURL .startsWith ("file:"))
            return true;

         if (fs .existsSync (url .fileURLToPath (fileURL)))
            return true;

         return false;
      });

      for (const fileURL of openTabs .filter (fileURL => !fileURL .startsWith ("id:")))
         electron .ipcRenderer .send ("add-recent-location", fileURL);

      if (openTabs .length)
         this .openTabs (openTabs, false);

      if (this .tabs .getTabs () .length)
      {
         const tab = this .getTabByURL (activeTab) ?? this .tabs .getTabByPosition (0);

         tab .activate ();
         tab .element .scrollIntoView (this .scrollOptions);
      }
      else
      {
         this .openTabs ();
      }
   }

   openTabs (urls = [""], activate = true)
   {
      if (!urls .length)
         return;

      const src = url .pathToFileURL (path .join (__dirname, "../assets/html/window.html"));

      for (let fileURL of urls)
      {
         // Make Tab URL

         if (fileURL && this .tabs .getTabs () .some (tab => tab .url === fileURL))
            continue;

         if (!fileURL)
            fileURL = `id:${md5 (Math .random ())}`;

         src .searchParams .set ("url", fileURL);

         // Create Tab

         const tab = this .tabs .addTab ({
            src: src,
            webviewAttributes: {
               preload: "window.js",
               nodeIntegration: true,
               webpreferences: "contextIsolation=false",
            },
            visible: true,
            active: false,
         });

         this .setTabURL (tab, fileURL);

         const config = this .getTabConfig (tab);

         config .setDefaultValues ({
            pinned: false,
         });

         // Tab Context Menu

         $(tab .element)
            .attr ("tabindex", 0)
            .on ("contextmenu", () => this .showContextMenu (tab));

         // Tab Icon

         tab .setIcon (this .getIcon (config .encoding ?? "DEFAULT"));

         // Close Button

         tab .on ("closing", (tab, abort) => this .tabClosing (tab, abort));
         tab .on ("close", (tab) => this .tabClose (tab));

         tab .closeButton = $(tab .element) .find (".tab-close");

         tab .closeButton .find ("button")
            .addClass ("material-symbols-outlined")
            .text ("close");

         // Sound Button

         tab .muteButton = $("<span></span>")
            .addClass (["tab-mute", "material-symbols-outlined"])
            .text ("volume_up")
            .on ("click", () => tab .webview .send ("mute", !tab .mute));

         tab .closeButton .before (tab .muteButton);

         // Pin Button

         tab .pinButton = $("<span></span>")
            .addClass ("tab-pin")
            .append ($("<span></span>")
               .addClass ("material-symbols-outlined")
               .text ("keep"));

         tab .closeButton .before (tab .pinButton);

         this .menuPinTab (tab .getPosition (), config .pinned);

         // Events

         tab .webview .addEventListener ("dom-ready", () =>
         {
            tab .domReady = true;

            this .activateTab (tab);
         });

         tab .webview .addEventListener ("ipc-message", event =>
         {
            switch (event .channel)
            {
               case "scene-encoding":
               {
                  config .encoding = event .args [0];
                  tab .setIcon (this .getIcon (event .args [0]));
                  break;
               }
               case "focus":
               {
                  document .activeElement ?.blur ();
                  this .tabs .getActiveTab () ?.webview .focus ();
                  break;
               }
               case "saved":
               {
                  this .setTabURL (tab, tab .url, ... event .args);
                  break;
               }
               case "mute-button":
               {
                  this .showMuteButton (tab, ... event .args);
                  break;
               }
               case "mute":
               {
                  this .setMute (tab, ... event .args);
                  break;
               }
               case "footer":
               {
                  this .buttons .setFooter (... event .args);
                  break;
               }
               case "sidebar":
               {
                  this .buttons .setSidebar (... event .args);
                  break;
               }
            }
         });

         tab .webview .addEventListener ("console-message", (event) =>
         {
            tab .webview .send ("console-message", event .level, event .sourceId, event .line, event .message);
         });
      }

      if (activate)
      {
         const tab = this .getTabs () .find (tab => urls .includes (tab .url))
            ?? this .tabs .getTabByPosition (this .tabs .getTabs () .length - 1);

         tab .activate ();
         tab .element .scrollIntoView (this .scrollOptions);
      }

      this .saveTabs ();
   }

   getIcon (encoding)
   {
      return this .icons .get (encoding) ?? this .icons .get ("OTHERS");
   }

   // Context Menu

   showContextMenu (tab)
   {
      $(tab .element) .trigger ("focus");

      const menu = [
         {
            label: tab .url .startsWith ("file:") || tab .url .startsWith ("id:") ? _("Copy Path") : _("Copy URL"),
            enabled: !tab .url .startsWith ("id:"),
            args: ["menuCopyURL", tab .getPosition ()],
         },
         {
            label: (() =>
            {
               switch (process .platform)
               {
                  case "darwin": return _("Reveal File in Finder");
                  case "win32":  return _("Reveal File in File Explorer");
                  default:       return _("Reveal File in File Manager");
               }
            })(),
            enabled: tab .url .startsWith ("file:"),
            args: ["menuShowItemInFolder", tab .getPosition ()],
         },
         { type: "separator" },
         {
            label: _("Reload Tab"),
            accelerator: "F5",
            args: ["menuReloadTab", tab .getPosition ()],
         },
         {
            label: tab .pinButton .is (":visible") ? _("Unpin Tab") : _("Pin Tab"),
            args: ["menuPinTab", tab .getPosition ()],
         },
         {
            label: tab .mute ? _("Unmute Tab") : _("Mute Tab"),
            args: ["menuToggleMuteTab", tab .getPosition ()],
         },
         { type: "separator" },
         {
            label: _("Move Tab"),
            submenu: [
               {
                  label: _("Move to Start"),
                  enabled: tab .getPosition () !== 0,
                  args: ["menuMoveTabToStart", tab .getPosition ()],
               },
               {
                  label: _("Move to End"),
                  enabled: tab .getPosition () !== this .getTabs () .length - 1,
                  args: ["menuMoveTabToEnd", tab .getPosition ()],
               },
            ],
         },
         { type: "separator" },
         {
            label: _("Close Tab"),
            args: ["menuCloseTab", tab .getPosition ()],
         },
         {
            label: _("Close Other Tabs"),
            args: ["menuCloseOtherTabs", tab .getPosition ()],
         },
         {
            label: _("Close All Tabs"),
            accelerator: "Option+CmdOrCtrl+W",
            args: ["menuCloseOtherTabs", -1],
         },
         { type: "separator" },
         {
            label: _("Reopen Closed Tab"),
            enabled: this .config .closedTabs .length,
            args: ["menuReopenClosedTab"],
         },
      ];

      const menuId = Math .random ();

      electron .ipcRenderer .send ("context-menu", "tabs-menu", menu, menuId);
      electron .ipcRenderer .once ("context-menu-will-close", (event, id) =>
      {
         if (id === menuId)
            $(tab .element) .trigger ("blur");
      });
   }

   menuCopyURL (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      if (tab .url .startsWith ("file:"))
         navigator .clipboard .writeText (url .fileURLToPath (tab .url));
      else
         navigator .clipboard .writeText (tab .url);
   }

   menuShowItemInFolder (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      electron .shell .showItemInFolder (url .fileURLToPath (tab .url));
   }

   menuReloadTab (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      this .reloadTab (tab);
   }

   menuPinTab (position, pinned)
   {
      const
         tab    = this .tabs .getTabByPosition (position),
         config = this .getTabConfig (tab);

      if (pinned ?? !tab .pinButton .is (":visible"))
      {
         config .pinned = true;

         tab .pinButton .show ();
         tab .closeButton .hide ();
      }
      else
      {
         config .pinned = false;

         tab .pinButton .hide ();
         tab .closeButton .show ();
      }
   }

   menuMoveTabToStart (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      tab .setPosition (0);
   }

   menuMoveTabToEnd (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      tab .setPosition (this .getTabs () .length);
   }

   menuToggleMuteTab (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      tab .webview .send ("mute", !tab .mute);
   }

   menuCloseTab (position)
   {
      const tab = this .tabs .getTabByPosition (position);

      tab .close (true);
   }

   menuCloseOtherTabs (position)
   {
      const
         tabs   = this .getTabs (),
         length = tabs .length;

      for (let i = length - 1; i >= 0; -- i)
      {
         if (i === position)
            continue;

         const tab = this .tabs .getTabByPosition (i);

         if (tab .pinButton .is (":visible"))
            continue;

         tab .close (true);
      }
   }

   menuReopenClosedTab ()
   {
      const
         closedTabs   = this .config .closedTabs,
         closedTabURL = closedTabs .pop ();

      this .config .closedTabs = closedTabs;

      if (!closedTabURL)
         return;

      if (closedTabURL .startsWith ("file:"))
      {
         if (!fs .existsSync (url .fileURLToPath (closedTabURL)))
            return this .menuReopenClosedTab (); // Try next.
      }

      this .openTabs ([closedTabURL]);
   }

   // Tab Handling

   getTabs ()
   {
      const cmp = (a, b) => (a > b) - (a < b);

      return this .tabs .getTabs ()
         .sort ((a, b) => cmp (a .getPosition (), b .getPosition ()));
   }

   getTabConfig (tab)
   {
      return new DataStorage (localStorage, `Sunrize.Tabs.${md5 (tab .url)}.`);
   }

   reloadTab (tab = this .tabs .getActiveTab ())
   {
      const src = url .pathToFileURL (path .join (__dirname, "../assets/html/window.html"));

      src .searchParams .set ("url", tab .url);

      tab .webview .src = src;

      this .setTabURL (tab, tab .url, true);
   }

   getTabByURL (fileURL)
   {
      return this .getTabs () .findLast (tab => tab .url === fileURL);
   }

   setTabURL (tab, fileURL, saved = true)
   {
      tab .url = fileURL;

      tab .setTitle ((fileURL .startsWith ("id:") ? _("New Scene") : path .basename (decodeURIComponent (new URL (fileURL) .pathname))) + (saved ? "" : "*"));

      $(tab .element) .find (".tab-title") .attr ("title", fileURL .startsWith ("id:") ? _("Currently still unsaved.") : decodeURI (fileURL));

      electron .ipcRenderer .send ("title", tab .getTitle ());
      electron .ipcRenderer .send ("add-recent-location", fileURL);

      this .saveTabs ();
   }

   activeTab = null;

   activateTab (tab)
   {
      if (!tab .domReady)
         return;

      if (tab !== this .tabs .getActiveTab ())
         return;

      this .activeTab ?.webview .send ("activate", false);
      tab .webview .send ("activate", true);

      this .activeTab = tab;
   }

   saveTabs ()
   {
      const
         tabs = this .getTabs (),
         urls = tabs .map (tab => tab .url);

      this .config .openTabs  = urls;
      this .config .activeTab = tabs .length ? this .tabs .getActiveTab () .url : undefined;
   }

   showMuteButton (tab, value)
   {
      if (value)
         tab .muteButton .show ();
      else
         tab .muteButton .hide ();
   }

   setMute (tab, value)
   {
      tab .mute = value;

      tab .muteButton .text (value ? "volume_mute" : "volume_up");
   }

   tabClosing (tab)
   {
      tab .webview .send ("close");

      this .menuPinTab (tab .getPosition (), false);

      if (tab !== this .tabs .getActiveTab ())
         return;

      const numTabs = this .tabs .getTabs () .length;

      if (numTabs === 1)
         return;

      const
         position = Math .max (tab .getPosition () - 1, 0),
         nextTab  = this .tabs .getTabByPosition (position);

      nextTab .activate ();
   }

   tabClose (tab)
   {
      // Save closed tab.

      const closedTabs = this .config .closedTabs;

      if (closedTabs .at (-1) !== tab .url)
      {
         closedTabs .push (tab .url);

         this .config .closedTabs = closedTabs .slice (-100);
      }

      // Add closed url to recent locations.

      electron .ipcRenderer .send ("add-recent-location", tab .url);

      // If all tabs are closed, open empty tab.

      if (!this .tabs .getTabs () .length)
         this .openTabs ();

      // Save tabs.

      this .saveTabs ();
   }

   saveFileAs (filePath)
   {
      const
         tab     = this .tabs .getActiveTab (),
         fileURL = url .pathToFileURL (filePath) .href;

      this .setTabURL (tab, fileURL);

      tab .webview .send ("save-file-as", filePath);
   }

   saveAllFiles ()
   {
      for (const tab of this .tabs .getTabs ())
         tab .webview .send ("save-file");
   }

   closeAllTabs ()
   {
      for (const tab of this .tabs .getTabs ())
      {
         if (tab .pinButton .is (":visible"))
            continue;

         tab .close (true);
      }
   }

   close ()
   {
      this .saveTabs ();

      for (const tab of this .tabs .getTabs ())
         tab .webview .send ("close");
   }

   quit ()
   {
      this .saveTabs ();

      const tabs = this .tabs .getTabs () .filter (tab => tab .initialized);

      let numTabs = tabs .length;

      for (const tab of tabs)
      {
         tab .webview .addEventListener ("ipc-message", (event) =>
         {
            if (event .channel !== "closed")
               return;

            if (--numTabs)
               return;

            window .close ();
         });
      }

      for (const tab of tabs)
         tab .webview .send ("close");
   }

   // Send messages to tabs

   forwardToActiveTab (channel)
   {
      electron .ipcRenderer .on (channel, (event, ... args) => this .tabs .getActiveTab () ?.webview .send (channel, ... args));
   }

   forwardToAllTabs (channel)
   {
      electron .ipcRenderer .on (channel, (event, ... args) => this .tabs .getTabs () .forEach (tab => tab .webview .send (channel, ... args)));
   }
}

class Buttons
{
   constructor (tabs, element)
   {
      this .tabs    = tabs;
      this .buttons = element;

      const darwin = process .platform === "darwin";

      this .toggleFooterButton = $("<span></span>")
         .addClass ("material-symbols-outlined")
         .attr ("title", darwin
            ? _("Toggle Panel. (⌘J)")
            : _("Toggle Panel. (Ctrl+J)"))
         .text ("dock_to_bottom")
         .appendTo (this .buttons)
         .on ("click", () => this .toggleFooter ());

      this .toggleSidebarButton = $("<span></span>")
         .addClass ("material-symbols-outlined")
         .attr ("title", darwin
            ? _("Toggle Sidebar. (⌘B)")
            : _("Toggle Sidebar. (Ctrl+B)"))
         .text ("dock_to_left")
         .appendTo (this .buttons)
         .on ("click", () => this .toggleSidebar ());
   }

   setFooter (state)
   {
      if (state)
         this .toggleFooterButton .addClass ("fill");
      else
         this .toggleFooterButton .removeClass ("fill");
   }

   toggleFooter ()
   {
      this .tabs .getActiveTab () ?.webview .send ("toggle-footer");
   }

   setSidebar (state)
   {
      if (state)
         this .toggleSidebarButton .addClass ("fill");
      else
         this .toggleSidebarButton .removeClass ("fill");
   }

   toggleSidebar ()
   {
      this .tabs .getActiveTab () ?.webview .send ("toggle-sidebar");
   }
}

module .exports = new Tabs ();
