
"use strict";

const
   $         = require ("jquery"),
   electron  = require ("electron"),
   Interface = require ("../Application/Interface"),
   util      = require ("util"),
   md5       = require ("md5"),
   _         = require ("../Application/GetText");

module .exports = class Console extends Interface
{
   HISTORY_MAX = 100;

   constructor (element)
   {
      super (`Sunrize.Console.${element .attr ("id")}.`);

      this .console            = element;
      this .suspendConsole     = false;
      this .historyIndex       = 0;
      this .history            = [ ];
      this .addMessageCallback = (event, ... args) => this .addMessage (... args);

      this .left = $("<div></div>")
         .addClass ("console-left")
         .appendTo (this .console);

      this .output = $("<div></div>")
         .addClass (["console-output", "output"])
         .attr ("tabindex", 0)
         .on ("keydown", event => this .outputKey (event))
         .appendTo (this .left);

      this .input = $("<div></div>")
         .addClass ("console-input")
         .appendTo (this .left);

      // Search Widget

      this .search = $("<div></div>")
         .addClass ("console-search")
         .appendTo (this .left)
         .hide ();

      this .search .resizable({
         handles: "w",
         minWidth: 285,
         resize: () => this .config .file .searchWidth = this .search .width (),
      });

      this .searchInputElements = $("<div></div>")
         .addClass ("console-search-input-elements")
         .appendTo (this .search);

      this .searchInput = $("<input>")
         .attr ("type", "text")
         .attr ("placeholder", _("Find"))
         .addClass ("console-search-input")
         .on ("input", () => this .searchString ())
         .on ("keydown", event => this .searchKey (event))
         .appendTo (this .searchInputElements);

      this .searchCaseSensitiveButton = $("<div></div>")
         .addClass (["codicon", "codicon-case-sensitive", "console-search-case-sensitive"])
         .on ("click", () => this .searchCaseSensitive (!this .config .file .searchCaseSensitive))
         .appendTo (this .searchInputElements);

      this .searchStatus = $("<div></div>")
         .addClass ("console-search-status")
         .text ("No results")
         .appendTo (this .search);

      this .searchPreviousButton = $("<div></div>")
         .addClass (["search-previous", "codicon", "codicon-arrow-up", "disabled"])
         .attr ("tabindex", 0)
         .on ("click", () => this .searchPrevious ())
         .appendTo (this .search);

      this .searchNextButton = $("<div></div>")
         .addClass (["search-next", "codicon", "codicon-arrow-down", "disabled"])
         .attr ("tabindex", 0)
         .on ("click", () => this .searchNext ())
         .appendTo (this .search);

      // Toolbar

      this .toolbar = $("<div></div>")
         .addClass (["toolbar", "vertical-toolbar", "secondary-toolbar", "console-toolbar"])
         .appendTo (this .console);

      this .searchButton = $("<span></span>")
         .addClass ("material-symbols-outlined")
         .attr ("title", _("Show search widget."))
         .text ("search")
         .on ("click", () => this .toggleSearch (!this .config .file .search))
         .appendTo (this .toolbar);

      $("<span></span>") .addClass ("separator") .appendTo (this .toolbar);

      this .suspendButton = $("<span></span>")
         .addClass ("material-symbols-outlined")
         .css ("scale", "0.8")
         .attr ("title", _("Suspend console output."))
         .text ("pause_circle")
         .on ("click", () => this .setSuspendConsole (!this .suspendConsole))
         .appendTo (this .toolbar);

      this .clearButton = $("<span></span>")
         .addClass ("material-symbols-outlined")
         .css ("scale", "0.8")
         .attr ("title", _("Clear console."))
         .text ("delete_forever")
         .on ("click", () => this .clearConsole ())
         .appendTo (this .toolbar);

      // Input

      this .textarea = $("<textarea></textarea>")
         .attr ("placeholder", _("Evaluate Script node code here, e.g. type `Browser.name`."))
         .attr ("tabindex", 0)
         .on ("keydown", event => this .onkeydown (event))
         .on ("keyup", event => this .onkeyup (event))
         .appendTo (this .input);

      if (this .console .attr ("id") !== "console")
      {
         this .output .html ($("#console .console-output") .html ());
         this .output .scrollTop (this .output .prop ("scrollHeight"));
      }

      electron .ipcRenderer .on ("console-message", this .addMessageCallback);
      electron .ipcRenderer .on ("download-item", (event, ... args) => this .downloadItem (... args));

      this .setup ();
   }

   configure ()
   {
      super .configure ();

      this .config .file .setDefaultValues ({
         history: [ ],
         search: false,
         searchWidth: 285,
         searchCaseSensitive: false,
      });

      this .history      = this .config .file .history .slice (-this .HISTORY_MAX);
      this .historyIndex = this .history .length;

      this .output .scrollTop (this .output .prop ("scrollHeight"));

      this .search .width (this .config .file .searchWidth);
      this .toggleSearch (this .config .file .search);
      this .searchCaseSensitive ();
   }

   async set_browser_initialized ()
   {
      super .set_browser_initialized ();

      await this .browser .loadComponents (this .browser .getComponent ("Scripting"));

      const Script = this .browser .getConcreteNode ("Script");

      this .scriptNode = new Script (this .browser .currentScene);

      this .scriptNode .setup ();
   }

   CONSOLE_MAX = 1000;

   // Add strings to exclude here:
   excludes = [
      "The vm module of Node.js is unsupported",
      "Uncaught TypeError: Cannot read properties of null (reading 'removeChild')",
      "aria-hidden",
      "<line>",
      // "Invalid asm.js: Invalid member of stdlib",
   ];

   messageTime = 0;

   logLevels = [
      "debug",
      "log",
      "warn",
      "error",
   ];

   #scrollOptions = { behavior: "instant", block: "end", container: "nearest" };

   addMessage (level, sourceId, line, message)
   {
      if (typeof message === "string" && this .excludes .some (exclude => message .includes (exclude)))
         return;

      const text = $("<p></p>")
         .addClass (typeof level === "string" ? level : (this .logLevels [level] ?? "log"))
         .attr ("title", sourceId ? `${sourceId}:${line}`: "");

      if (message instanceof $)
         text .append (message);
      else
         text .text (message);

      if (performance .now () - this .messageTime > 1_000)
         this .addSplitter ();

      this .messageTime = performance .now ();

      this .output .children (`:not(:nth-last-child(-n+${this .CONSOLE_MAX}))`) .remove ();
      this .output .append (text);
      text .get (0) .scrollIntoView (this .#scrollOptions);

      this .findElements (text, this .currentElement, false);

      return text;
   }

   addSplitter ()
   {
      const splitter = $("<p></p>") .addClass ("splitter");

      this .output .append (splitter);

      splitter .get (0) .scrollIntoView (this .#scrollOptions);
   }

   setSuspendConsole (value)
   {
      this .suspendConsole = value;

      if (value)
      {
         electron .ipcRenderer .off ("console-message", this .addMessageCallback);
         this .addMessage ("info", __filename, 0, `Console output suspended at ${new Date () .toLocaleTimeString ()}.`);
         this .suspendButton .addClass ("active");
      }
      else
      {
         electron .ipcRenderer .on ("console-message", this .addMessageCallback);
         this .addMessage ("info", __filename, 0, `Console output enabled at ${new Date () .toLocaleTimeString ()}.`);
         this .suspendButton .removeClass ("active");
      }
   }

   clearConsole ()
   {
      this .messageTime = 0;

      this .output .empty ();
      this .addMessage ("info", __filename, 0, `Console cleared at ${new Date () .toLocaleTimeString ()}.`);
      this .searchString ();
   }

   onkeydown (event)
   {
      switch (event .key)
      {
         case "Enter":
         {
            this .evaluateSourceCode (event);
            return;
         }
         case "ArrowUp":
         {
            if (this .historyIndex === this .history .length)
            {
               const text = this .textarea .val () .trim ();

               if (text && text !== this .history .at (-1))
                  this .history .push (text);
            }

            this .config .file .history = this .history;

            this .historyIndex = Math .max (this .historyIndex - 1, 0);

            if (this .historyIndex < this .history .length)
               this .textarea .val (this .history [this .historyIndex]);

            this .adjustTextAreaHeight ();
            return;
         }
         case "ArrowDown":
         {
            this .historyIndex = Math .min (this .historyIndex + 1, this .history .length - 1);

            if (this .historyIndex < this .history .length)
               this .textarea .val (this .history [this .historyIndex]);

            this .adjustTextAreaHeight ();
            return;
         }
      }
   }

   onkeyup ()
   {
      this .adjustTextAreaHeight ();
   }

   adjustTextAreaHeight ()
   {
      const div = $("<div></div>")
         .css ({
            "width": `${this .textarea .width ()}px`,
            "white-space": "pre-wrap",
            "word-wrap": "break-word",
         })
         .text (this .textarea .val ())
         .appendTo ($("body"));

      this .input .css ("height", `${div .height () + 5}px`);
      this .output .css ("height", `calc(100% - ${this .input .height ()}px)`);

      div .remove ();
   }

   downloadItem (state, filePath, ... args)
   {
      if (!filePath)
         return;

      const id = `download-item-${md5 (filePath)}`;

      if (!$(`#${id}`) .length)
      {
         const message = this .addMessage ("info", "", 0, $(`<span id="${id}"></span>`));

         setTimeout (() => message .get (0) .scrollIntoView (this .#scrollOptions));
      }

      switch (state)
      {
         case "interrupted":
         {
            $(`#${id}`) .text (util .format (_(`Downloading "%s" interrupted.`), filePath));
            break;
         }
         case "paused":
         {
            $(`#${id}`) .text (util .format (_(`Downloading "%s" paused.`), filePath));
            break;
         }
         case "progress":
         {
            const percent = args [0] * 100;

            $(`#${id}`) .text (util .format (_(`Downloading "%s": %s %%.`), filePath, percent .toFixed (1)));
            break;
         }
         case "completed":
         {
            const title = (() =>
            {
               switch (process .platform)
               {
                  case "darwin": return _("Reveal file in Finder.");
                  case "win32":  return _("Reveal file in File Explorer.");
                  default:       return _("Reveal file in File Manager.");
               }
            })();

            const element = $(util .format (_(`<span>Downloading <a href="#" title="%s">%s</a> completed.</span>`), title, filePath));

            element .find ("a") .on ("click", event =>
            {
               event .preventDefault ();
               event .stopPropagation ();

               electron .shell .showItemInFolder (filePath);
            });

            $(`#${id}`)
               .removeAttr ("id")
               .empty ()
               .append (element);

            break;
         }
         case "failed":
         {
            $(`#${id}`)
               .removeAttr ("id")
               .text (util .format (_(`Downloading "%s" failed.`), filePath));

            break;
         }
      }
   }

   evaluateSourceCode (event)
   {
      event .preventDefault ();

      const text = this .textarea .val () .trim ();

      if (!text)
         return;

      if (text !== this .history .at (-1))
         this .history .push (text);

      this .config .file .history = this .history;

      this .historyIndex = this .history .length;

      console .info (text);

      try
      {
         console .debug (this .scriptNode .evaluate (text));
      }
      catch (error)
      {
         console .error (error);
      }

      this .textarea .val ("");
   }

   toggleSearch (visible)
   {
      this .config .file .search = visible;

      if (visible)
      {
         this .searchButton .addClass ("active");
         this .search .show ();
         this .searchInput .trigger ("focus");

         this .searchString ();
      }
      else
      {
         this .searchButton .removeClass ("active");
         this .search .hide ();
         this .output .find (".selected") .removeClass ("selected");
      }
   }

   searchString ()
   {
      this .foundElements = [ ];

      this .findElements (this .output .children (), 0, true);
   }

   findElements (elements, currentElement, scroll)
   {
      if (this .search .is (":hidden"))
         return;

      const
         toString = this .searchCaseSensitiveButton .hasClass ("active") ? "toString" : "toLowerCase",
         string   = this .searchInput .val () [toString] ();

      if (!string)
         return;

      this .foundElements = this .foundElements .concat (Array .from (elements, element => $(element))
         .filter (element => element .text () [toString] () .includes (string)));

      this .updateCurrentElement (currentElement, scroll);
   }

   searchKey (event)
   {
      switch (event .key)
      {
         case "Enter":
         {
            if (!this .foundElements .length)
               break;

            if (event .shiftKey)
               this .searchPrevious ();
            else
               this .searchNext ();

            break;
         }
      }
   }

   searchCaseSensitive (value = this .config .file .searchCaseSensitive)
   {
      this .config .file .searchCaseSensitive = value;

      if (this .config .file .searchCaseSensitive)
         this .searchCaseSensitiveButton .addClass ("active");
      else
         this .searchCaseSensitiveButton .removeClass ("active");

      this .searchInput .trigger ("focus");

      this .searchString ();
   }

   searchPrevious ()
   {
      this .updateCurrentElement (this .currentElement - 1);
   }

   searchNext ()
   {
      this .updateCurrentElement (this .currentElement + 1);
   }

   updateCurrentElement (value, scroll = true)
   {
      if (value < 0)
         value = this .foundElements .length - 1;

      if (value >= this .foundElements .length)
         value = 0;

      this .currentElement = value;

      this .output .find (".selected") .removeClass ("selected");

      if (this .foundElements .length)
      {
         const element = this .foundElements [this .currentElement];

         element .addClass ("selected");

         if (scroll)
            element .get (0) .scrollIntoView ({ block: "center", inline: "start", behavior: "smooth", container: "nearest" });

         this .searchStatus .text (util .format (_("%d of %d"), this .currentElement + 1, this .foundElements .length));
         this .searchPreviousButton .removeClass ("disabled");
         this .searchNextButton     .removeClass ("disabled");
      }
      else
      {
         this .searchStatus .text (`No results`);
         this .searchPreviousButton .addClass ("disabled");
         this .searchNextButton     .addClass ("disabled");
      }
   }

   outputKey (event)
   {
      switch (event .key)
      {
         case "f":
         {
            if (event .ctrlKey || event .metaKey)
            {
               this .searchInput .val (window .getSelection () .toString ());
               this .searchInput .trigger ("select");

               this .toggleSearch (true);
            }

            break;
         }
      }
   }
};
