//go:build !linux

package managed

import "os"

func lockDir(string) (*os.File, error) { return nil, os.ErrInvalid }
