package com.projectjerry.android.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.Base64

class EmergencyStopRecoveryKeyPinTest {
    @Test fun missingBuildTimePinFailsClosed() {
        assertNull(EmergencyStopRecoveryKeyPin.loadOrNull())
    }

    @Test fun acceptsOnlyWellFormedHttpsP256PublicPin() {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"))
        val publicDer = Base64.getEncoder().encodeToString(generator.generateKeyPair().public.encoded)

        val pin = EmergencyStopRecoveryKeyPin.parse(
            "recovery-key-v1",
            "https://jerry.example/security",
            publicDer,
        )

        assertNotNull(pin)
        assertEquals("recovery-key-v1", pin?.keyId)
        assertEquals("https://jerry.example/security", pin?.issuer)
        assertEquals(256, (pin?.publicKey as ECPublicKey).params.curve.field.fieldSize)
    }

    @Test fun rejectsIncompleteMalformedOrNonHttpsPins() {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp256r1"))
        val validDer = Base64.getEncoder().encodeToString(generator.generateKeyPair().public.encoded)

        assertNull(EmergencyStopRecoveryKeyPin.parse("", "https://jerry.example", validDer))
        assertNull(EmergencyStopRecoveryKeyPin.parse("key-1", "http://jerry.example", validDer))
        assertNull(EmergencyStopRecoveryKeyPin.parse("key-1", "https://user@jerry.example", validDer))
        assertNull(EmergencyStopRecoveryKeyPin.parse("key-1", "https://jerry.example?x=1", validDer))
        assertNull(EmergencyStopRecoveryKeyPin.parse("key-1", "https://jerry.example:99999", validDer))
        assertNull(EmergencyStopRecoveryKeyPin.parse("key-1", "https://jerry.example", "not-base64"))
    }

    @Test fun rejectsNonP256EllipticCurve() {
        val generator = KeyPairGenerator.getInstance("EC")
        generator.initialize(ECGenParameterSpec("secp384r1"))
        val publicDer = Base64.getEncoder().encodeToString(generator.generateKeyPair().public.encoded)
        assertNull(EmergencyStopRecoveryKeyPin.parse(
            "recovery-key-v1", "https://jerry.example", publicDer,
        ))
    }
}
