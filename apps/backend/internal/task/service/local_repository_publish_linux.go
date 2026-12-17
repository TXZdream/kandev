//go:build linux

package service

import "golang.org/x/sys/unix"

func publishLocalRepository(stagingPath, targetPath string) error {
	return unix.Renameat2(unix.AT_FDCWD, stagingPath, unix.AT_FDCWD, targetPath, unix.RENAME_NOREPLACE)
}
