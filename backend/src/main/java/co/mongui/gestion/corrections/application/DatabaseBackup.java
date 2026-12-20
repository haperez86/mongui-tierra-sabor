package co.mongui.gestion.corrections.application;

import java.nio.file.Path;

/** Respaldo de la base de datos previo a una operación destructiva. Lo reemplaza un doble en las pruebas. */
public interface DatabaseBackup {

    /**
     * Genera un respaldo completo y verificado, o lanza una excepción sin haber tocado nada.
     *
     * @return el archivo del respaldo
     */
    Path backup();
}
