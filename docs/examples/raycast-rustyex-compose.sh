#!/bin/bash

# Raycast script command. It opens rustyex with a draft in one space.
# rustyex never sends the text. You read the draft and press Enter.
#
# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Draft in rustyex
# @raycast.mode silent
# @raycast.packageName rustyex
# @raycast.argument1 { "type": "text", "placeholder": "Message" }
#
# Set SPACE_ID to the id of a space. In rustyex, open the space menu and choose Copy space ID.

SPACE_ID="paste-the-space-id-here"

# Percent-encode the message with the Python that ships with macOS.
TEXT=$(/usr/bin/python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1")

open "rustyex://compose?space=${SPACE_ID}&text=${TEXT}"
