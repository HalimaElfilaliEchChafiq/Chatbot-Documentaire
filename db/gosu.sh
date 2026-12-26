#!/bin/sh
# Takes the place of the gosu program of the base image, whose Go library has known vulnerabilities.
user="$1"
shift
exec setpriv --reuid="$user" --regid="$user" --init-groups "$@"
